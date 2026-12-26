import { keyFingerprint } from '../lib/fingerprint';
import { newId } from '@/lib/ids';
import { loadCompany } from '@/modules/company/server';
import { listBundles } from '@/modules/batches/server';
import { sqlPorts, type LedgerPorts } from '@/modules/inventory/server/ports';
import { one, rows, sql, type Executor } from '@/modules/inventory/server/sql';
import {
  CERT_CONTENT_VERSION, bundlesSummary, buildParamLines, canMove, checkAuthenticity, hashContent, issueCertificateSchema, revokeCertificateSchema, sumBundles,
  supersedeCertificateSchema, type Authenticity, type CertificateContent, type CertificateStatus,
} from '../lib/certificate';
import { GENESIS_HASH, TOKEN_RE, newVerifyToken, signText, signingInput } from '../lib/signing';
import { QualityError, type Actor } from '../lib/types';
import { clean, iso, parse, requirePermission } from './common';
import { getInspection } from './inspections';
import { loadSigner } from './keys';
import { loadQualitySettings } from './settings';

const CHAIN_LOCK = 727276;

const COLS = sql.raw(`c.id, c.number, c.version, c.status, c.inspection_id AS "inspectionId", c.batch_id AS "batchId", c.customer_party_id AS "customerPartyId", c.order_ref AS "orderRef",
  c.bundles_covered AS "bundlesCovered", c.issued_at::text AS "issuedAt", c.content, c.content_hash AS "contentHash", c.signature, c.signing_key_id AS "signingKeyId",
  c.prev_certificate_hash AS "prevCertificateHash", c.verify_token AS "verifyToken", c.supersedes_id AS "supersedesId", c.revoked_reason AS "revokedReason"`);

export interface CertificateRow {
  id: string; number: string; version: number; status: CertificateStatus; inspectionId: string; batchId: string; customerPartyId: string | null; orderRef: string | null;
  bundlesCovered: string; issuedAt: string; content: CertificateContent; contentHash: string; signature: string; signingKeyId: string; prevCertificateHash: string;
  verifyToken: string; supersedesId: string | null; revokedReason: string | null;
}

export async function getCertificate(tx: Executor, id: string): Promise<CertificateRow | undefined> {
  return one<CertificateRow>(tx, sql`SELECT ${COLS} FROM certificates c WHERE c.id = ${id}::uuid`);
}

export async function listCertificates(tx: Executor, f: { batchId?: string; inspectionId?: string; status?: CertificateStatus; search?: string; currentOnly?: boolean; limit?: number; offset?: number } = {}) {
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 200);
  const search = f.search?.trim() ? `%${f.search.trim().replace(/[\\%_]/g, '\\$&')}%` : null;
  const where = sql`
    WHERE (${!f.batchId} OR c.batch_id = ${f.batchId ?? null}::uuid) AND (${!f.inspectionId} OR c.inspection_id = ${f.inspectionId ?? null}::uuid)
      AND (${!f.status} OR c.status = ${f.status ?? null}) AND (${!f.currentOnly} OR c.status <> 'superseded')
      AND (${search === null} OR c.number ILIKE ${search} OR b.batch_no ILIKE ${search} OR c.order_ref ILIKE ${search})`;
  const items = await rows<Omit<CertificateRow, 'content' | 'signature' | 'contentHash' | 'prevCertificateHash'> & { batchNo: string }>(tx, sql`
    SELECT c.id, c.number, c.version, c.status, c.inspection_id AS "inspectionId", c.batch_id AS "batchId", c.customer_party_id AS "customerPartyId", c.order_ref AS "orderRef",
      c.bundles_covered AS "bundlesCovered", c.issued_at::text AS "issuedAt", c.signing_key_id AS "signingKeyId", c.verify_token AS "verifyToken", c.supersedes_id AS "supersedesId",
      c.revoked_reason AS "revokedReason", b.batch_no AS "batchNo"
    FROM certificates c JOIN production_batches b ON b.id = c.batch_id ${where} ORDER BY c.issued_at DESC, c.id DESC LIMIT ${limit} OFFSET ${Math.max(f.offset ?? 0, 0)}`);
  const total = await one<{ n: number }>(tx, sql`SELECT count(*)::int AS n FROM certificates c JOIN production_batches b ON b.id = c.batch_id ${where}`);
  return { items, total: total?.n ?? 0 };
}

interface Selection { bundleIds?: string[]; range?: { from: string; to: string } }

/** The bundles a certificate covers: an explicit list, an inclusive bundle-number range, or every non-voided bundle of the batch. */
async function selectBundles(tx: Executor, batchId: string, sel: Selection) {
  const all = (await listBundles(batchId, { includeVoided: false, tx })).map((b) => ({ id: b.id, bundleNo: b.bundleNo, pieces: b.pieces, weightKg: b.weightKg }));
  all.sort((a, b) => (a.bundleNo < b.bundleNo ? -1 : 1));
  let picked = all;
  if (sel.bundleIds) {
    const want = new Set(sel.bundleIds);
    picked = all.filter((b) => want.has(b.id));
    if (picked.length !== want.size) throw new QualityError('bundle_not_in_batch', {}, 409);
  } else if (sel.range) {
    const { from, to } = sel.range;
    if (from > to) throw new QualityError('bundle_range_invalid', {}, 422);
    picked = all.filter((b) => b.bundleNo >= from && b.bundleNo <= to);
  }
  if (picked.length === 0) throw new QualityError('no_bundles', {}, 409);
  return picked;
}

/** Newest certificate of the chain (the one no other certificate points to). Callers hold the chain lock. */
async function chainHead(tx: Executor): Promise<string> {
  const head = await one<{ h: string }>(tx, sql`SELECT c.content_hash AS h FROM certificates c WHERE NOT EXISTS (SELECT 1 FROM certificates n WHERE n.prev_certificate_hash = c.content_hash)`);
  return head?.h ?? GENESIS_HASH;
}

interface Build { inspectionId: string; customerPartyId?: string | null; orderRef?: string | null; selection: Selection; number?: string; version?: number; supersedes?: { id: string; number: string; version: number; reason: string }; id?: string }

async function create(tx: Executor, b: Build, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts): Promise<CertificateRow> {
  const now = ctx.now ?? new Date();
  const insp = await getInspection(tx, b.inspectionId);
  if (!insp) throw new QualityError('inspection_not_found', {}, 404);
  if (insp.status !== 'approved' || !insp.approvedBy || !insp.approvedAt) throw new QualityError('inspection_not_approved', { status: insp.status }, 409);
  const batch = await one<{ id: string; batchNo: string; heatNumber: string | null; rollingBatchRef: string | null; itemId: string; code: string; names: CertificateContent['product']['names']; grade: string | null }>(tx, sql`
    SELECT b.id, b.batch_no AS "batchNo", b.heat_number AS "heatNumber", b.rolling_batch_ref AS "rollingBatchRef", i.id AS "itemId", i.code::text AS code, i.names, i.grade
    FROM production_batches b JOIN items i ON i.id = b.product_item_id WHERE b.id = ${insp.batchId}::uuid`);
  if (!batch) throw new QualityError('batch_not_found', {}, 404);
  const customer = b.customerPartyId ? await one<{ id: string; code: string; names: CertificateContent['product']['names'] }>(tx, sql`SELECT id, code::text AS code, names FROM parties WHERE id = ${b.customerPartyId}::uuid`) : undefined;
  if (b.customerPartyId && !customer) throw new QualityError('customer_not_found', {}, 404);
  const approver = await one<{ name: string }>(tx, sql`SELECT full_name AS name FROM users WHERE id = ${insp.approvedBy}::uuid`);
  const bundles = await selectBundles(tx, insp.batchId, b.selection);
  const { company } = await loadCompany(tx);
  const lines = buildParamLines(insp.parameters, insp.values);
  const signer = await loadSigner(tx);
  const { certificateFooter } = await loadQualitySettings(tx);

  await tx.execute(sql`SELECT pg_advisory_xact_lock(${CHAIN_LOCK})`);
  const prev = await chainHead(tx);
  const number = b.number ?? (await ports.allocateNumber(tx, 'certificate', now));
  const version = b.version ?? 1;
  const content: CertificateContent = {
    v: CERT_CONTENT_VERSION, number, version, issuedAt: iso(now),
    company: { legalName: company.legalName, address: company.address, taxIds: company.taxIds.map(({ label, value }) => ({ label, value })) },
    customer: customer ?? null, orderRef: clean(b.orderRef),
    product: { id: batch.itemId, code: batch.code, names: batch.names, grade: batch.grade },
    standardText: insp.standardText, template: { id: insp.templateId, version: insp.templateVersion },
    batch: { id: batch.id, batchNo: batch.batchNo, heatNumber: batch.heatNumber, rollingBatchRef: batch.rollingBatchRef },
    inspection: { id: insp.id, number: insp.number, sampleRefs: insp.sampleRefs, overall: insp.overall, submittedAt: insp.submittedAt },
    bundles: bundles.map(({ bundleNo, pieces, weightKg }) => ({ bundleNo, pieces, weightKg })),
    totals: sumBundles(bundles),
    chemical: lines.filter((l) => l.group === 'chemical'), mechanical: lines.filter((l) => l.group === 'mechanical'), other: lines.filter((l) => l.group !== 'chemical' && l.group !== 'mechanical'),
    decisions: insp.decisions.map((d) => ({ decision: d.decision, reason: d.reason, decidedAt: d.decidedAt })),
    approver: { id: insp.approvedBy, name: approver?.name ?? '', approvedAt: insp.approvedAt },
    supersedes: b.supersedes ? { number: b.supersedes.number, version: b.supersedes.version, reason: b.supersedes.reason } : null,
    ...(Object.values(certificateFooter).some(Boolean) ? { footer: certificateFooter } : {}),
  };
  const contentHash = hashContent(content);
  const signature = signText(signingInput({ number, version, contentHash, prevCertificateHash: prev }), signer.privateKey);
  const id = b.id ?? newId();
  const token = newVerifyToken();
  await tx.execute(sql`
    INSERT INTO certificates (id, number, version, status, inspection_id, batch_id, customer_party_id, order_ref, bundles_covered, issued_at, content, content_hash, signature, signing_key_id, prev_certificate_hash, verify_token, supersedes_id)
    VALUES (${id}::uuid, ${number}, ${version}, 'valid', ${insp.id}::uuid, ${insp.batchId}::uuid, ${customer?.id ?? null}::uuid, ${content.orderRef}, ${bundlesSummary(bundles.map((x) => x.bundleNo))},
      ${iso(now)}::timestamptz, ${JSON.stringify(content)}::jsonb, ${contentHash}, ${signature}, ${signer.keyId}::uuid, ${prev}, ${token}, ${b.supersedes?.id ?? null}::uuid)`);
  return (await getCertificate(tx, id))!;
}

/** Issues a first-version certificate for an approved inspection (`quality.certificates`). Retrying with the same `id` returns the stored one. */
export async function issueCertificate(tx: Executor, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<CertificateRow> {
  requirePermission(ctx.actor, 'quality.certificates');
  const v = parse(issueCertificateSchema, input);
  if (v.id) { const seen = await getCertificate(tx, v.id); if (seen) return seen; }
  await tx.execute(sql`SELECT 1 FROM qc_inspections WHERE id = ${v.inspectionId}::uuid FOR SHARE`);
  const cert = await create(tx, { inspectionId: v.inspectionId, customerPartyId: v.customerPartyId, orderRef: v.orderRef, selection: { bundleIds: v.bundleIds, range: v.range }, id: v.id }, ctx, ports);
  await ports.writeAudit(tx, { action: 'quality.certificate.issue', entityType: 'certificate', entityId: cert.id, summary: { number: cert.number, version: 1, batchNo: cert.content.batch.batchNo, bundles: cert.bundlesCovered }, actor: ctx.actor, at: ctx.now ?? new Date() });
  return cert;
}

/**
 * A correction: issues version n+1 under the same number and marks the old version superseded. The old row keeps its content and
 * signature (the database trigger only lets `status` change), so both versions stay verifiable.
 */
export async function supersedeCertificate(tx: Executor, certificateId: string, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<CertificateRow> {
  requirePermission(ctx.actor, 'quality.certificates');
  const v = parse(supersedeCertificateSchema, input);
  if (v.id) { const seen = await getCertificate(tx, v.id); if (seen) return seen; }
  const old = await one<{ id: string; number: string; version: number; status: CertificateStatus; inspectionId: string; customerPartyId: string | null; orderRef: string | null }>(tx, sql`
    SELECT id, number, version, status, inspection_id AS "inspectionId", customer_party_id AS "customerPartyId", order_ref AS "orderRef" FROM certificates WHERE id = ${certificateId}::uuid FOR UPDATE`);
  if (!old) throw new QualityError('certificate_not_found', {}, 404);
  if (!canMove(old.status, 'superseded')) throw new QualityError('certificate_not_valid', { status: old.status }, 409);
  const now = ctx.now ?? new Date();
  await tx.execute(sql`UPDATE certificates SET status = 'superseded' WHERE id = ${old.id}::uuid`);
  const cert = await create(tx, {
    inspectionId: old.inspectionId, customerPartyId: v.customerPartyId === undefined ? old.customerPartyId : v.customerPartyId, orderRef: v.orderRef === undefined ? old.orderRef : v.orderRef,
    selection: { bundleIds: v.bundleIds, range: v.range }, number: old.number, version: old.version + 1, supersedes: { id: old.id, number: old.number, version: old.version, reason: v.reason }, id: v.id,
  }, ctx, ports);
  await ports.writeAudit(tx, { action: 'quality.certificate.supersede', entityType: 'certificate', entityId: cert.id, summary: { number: cert.number, from: old.version, to: cert.version }, reason: v.reason, actor: ctx.actor, at: now });
  return cert;
}

/** Withdraws a certificate for good (`quality.revoke`, reason mandatory). Valid and superseded versions can be revoked; revoked is final. */
export async function revokeCertificate(tx: Executor, certificateId: string, input: unknown, ctx: { actor: Actor; now?: Date }, ports: LedgerPorts = sqlPorts): Promise<CertificateRow> {
  requirePermission(ctx.actor, 'quality.revoke');
  const v = parse(revokeCertificateSchema, input);
  const row = await one<{ status: CertificateStatus; number: string; version: number }>(tx, sql`SELECT status, number, version FROM certificates WHERE id = ${certificateId}::uuid FOR UPDATE`);
  if (!row) throw new QualityError('certificate_not_found', {}, 404);
  if (!canMove(row.status, 'revoked')) throw new QualityError('certificate_revoked', {}, 409);
  await tx.execute(sql`UPDATE certificates SET status = 'revoked', revoked_reason = ${v.reason} WHERE id = ${certificateId}::uuid`);
  await ports.writeAudit(tx, { action: 'quality.certificate.revoke', entityType: 'certificate', entityId: certificateId, summary: { number: row.number, version: row.version, was: row.status }, reason: v.reason, actor: ctx.actor, at: ctx.now ?? new Date() });
  return (await getCertificate(tx, certificateId))!;
}

export interface VerifyResult {
  found: boolean;
  revokedReason?: string | null; newerToken?: string | null; keyFingerprint?: string | null;
  status?: CertificateStatus;
  authenticity?: Authenticity;
  number?: string; version?: number; currentVersion?: number; issuedAt?: string;
  company?: CertificateContent['company']['legalName'];
  customer?: CertificateContent['product']['names'] | null;
  product?: CertificateContent['product']['names']; grade?: string | null; heatNumber?: string | null; batchNo?: string; bundlesCovered?: string; orderRef?: string | null;
}

/**
 * Public check by QR token. Recomputes the content hash and verifies the signature against the key stored with the certificate.
 * The answer carries no internals (no hashes, keys, user ids or revoke reasons). An altered record reports no content at all.
 */
export async function verifyCertificateToken(tx: Executor, token: string): Promise<VerifyResult> {
  if (!TOKEN_RE.test(token)) return { found: false };
  const row = await one<CertificateRow & { publicKey: string | null; batchNo: string }>(tx, sql`
    SELECT ${COLS}, k.public_key AS "publicKey", b.batch_no AS "batchNo" FROM certificates c JOIN production_batches b ON b.id = c.batch_id LEFT JOIN signing_keys k ON k.id = c.signing_key_id WHERE c.verify_token = ${token}`);
  if (!row) return { found: false };
  const { authenticity } = checkAuthenticity(row, row.publicKey);
  if (authenticity === 'altered') return { found: true, status: row.status, authenticity, number: row.number, version: row.version };
  const latest = await one<{ v: number; token: string }>(tx, sql`SELECT version::int AS v, verify_token AS token FROM certificates WHERE number = ${row.number} ORDER BY version DESC LIMIT 1`);
  const revoked = row.status === 'revoked' ? await one<{ reason: string }>(tx, sql`SELECT revoked_reason AS reason FROM certificates WHERE id = ${row.id}::uuid`) : undefined;
  const c = row.content;
  return {
    revokedReason: revoked?.reason ?? null,
    newerToken: latest && latest.v > row.version ? latest.token : null,
    keyFingerprint: row.publicKey ? keyFingerprint(row.publicKey) : null,
    found: true, status: row.status, authenticity, number: row.number, version: row.version, currentVersion: latest?.v ?? row.version, issuedAt: row.issuedAt,
    company: c.company.legalName, customer: c.customer?.names ?? null, product: c.product.names, grade: c.product.grade, heatNumber: c.batch.heatNumber, batchNo: c.batch.batchNo,
    bundlesCovered: row.bundlesCovered, orderRef: c.orderRef,
  };
}

/** Same check for a stored row inside the app (detail screen, PDF): includes the reasons an altered record failed. */
export async function checkCertificate(tx: Executor, id: string) {
  const row = await one<CertificateRow & { publicKey: string | null }>(tx, sql`SELECT ${COLS}, k.public_key AS "publicKey" FROM certificates c LEFT JOIN signing_keys k ON k.id = c.signing_key_id WHERE c.id = ${id}::uuid`);
  if (!row) throw new QualityError('certificate_not_found', {}, 404);
  return { certificate: row, ...checkAuthenticity(row, row.publicKey) };
}
