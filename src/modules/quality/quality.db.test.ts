import { readdirSync, readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Tx } from '@/db/client';
import { newId } from '@/lib/ids';
import { createBatch, getBatch } from '@/modules/batches/server/batches';
import { issueToBatch } from '@/modules/batches/server/issue';
import { recordOutput } from '@/modules/batches/server/output';
import { assertDispatchable } from '@/modules/inventory/server/dispatch-guard';
import { postStockMovement } from '@/modules/inventory/server/ledger';
import {
  addTemplateVersion, approveInspection, createInspection, createParameter, createTemplate, decideHold, getInspection, issueCertificate, revokeCertificate, saveInspectionValues,
  submitInspection, supersedeCertificate, verifyCertificateToken,
} from './server';
import { loadSigner, signerState } from './server/keys';

/** Runs only with PG_TEST_URL set. Each run uses its own schema and drops it at the end. */
const url = process.env.PG_TEST_URL;
const schema = `qc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
process.env.APP_SECRET ??= 's'.repeat(40);
const env = { APP_SECRET: process.env.APP_SECRET };
let sql: postgres.Sql;
let orm: ReturnType<typeof drizzle>;
const run = <T>(fn: (tx: Tx) => Promise<T>) => orm.transaction((tx) => fn(tx as unknown as Tx));
const code = async (p: Promise<unknown>) => { try { await p; } catch (e) { return (e as { code?: string }).code ?? String(e); } return null; };
const grants = (...p: string[]) => (k: string) => p.includes(k);
let lab: { userId: string; label: string; can: (p: string) => boolean };
let chief: typeof lab;
let tmt: string, scrap: string, customer: string, supplier: string, templateId: string;

async function batchAwaitingQc(heat: string) {
  const b = await run((tx) => createBatch(tx, { productItemId: tmt, heatNumber: heat, actor: chief }));
  await run((tx) => postStockMovement(tx, { kind: 'receipt', itemId: scrap, quantity: '1000.000', partyId: supplier, sourceType: 'weighbridge_transaction', sourceId: `wb-${heat}`, actor: chief }));
  await run((tx) => issueToBatch(tx, { batchId: b.id, lines: [{ itemId: scrap, quantity: '1000.000' }], actor: chief }));
  await run((tx) => recordOutput(tx, { batchId: b.id, quantity: '900.000', pieces: 90, bundles: { mode: 'manual', bundles: [{ pieces: 45, weightKg: '450.000' }, { pieces: 45, weightKg: '450.000' }] }, actor: chief }));
  return b.id;
}
const values = (c: string, ys: string) => [{ sampleNo: 1, values: { carbon: c, yield_strength: ys } }];
async function inspected(heat: string, c: string, ys: string) {
  const batchId = await batchAwaitingQc(heat);
  const insp = await run((tx) => createInspection(tx, { batchId, templateId }, { actor: lab }));
  await run((tx) => saveInspectionValues(tx, insp.id, { samples: values(c, ys) }, { actor: lab }));
  return { batchId, id: insp.id };
}

describe.skipIf(!url)('quality server on PostgreSQL', () => {
  beforeAll(async () => {
    const admin = postgres(url!, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`CREATE SCHEMA ${schema}`);
    await admin.end();
    sql = postgres(url!, { max: 4, prepare: false, onnotice: () => {}, connection: { search_path: `${schema},public` } });
    const dir = new URL('../../../db/migrations/', import.meta.url);
    for (const name of readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort()) await sql.unsafe(readFileSync(new URL(name, dir), 'utf8'));
    orm = drizzle(sql);
    const [u1, u2] = [newId(), newId()];
    await sql`INSERT INTO users (id, username, full_name, password_hash) VALUES (${u1}, 'lab1', 'Lab One', 'x'), (${u2}, 'qc1', 'QC Chief', 'x')`;
    lab = { userId: u1, label: 'Lab One', can: grants('quality.view', 'quality.enter') };
    chief = { userId: u2, label: 'QC Chief', can: () => true };
    tmt = newId(); scrap = newId(); customer = newId(); supplier = newId();
    await sql`INSERT INTO items (id, code, names, type, base_unit, batch_tracked, diameter_mm, grade, standard_length_m) VALUES (${tmt}, 'TMT16', ${JSON.stringify({ en: 'TMT 16 mm' })}::jsonb, 'finished_product', 'kg', true, 16, 'Fe500D', 12)`;
    await sql`INSERT INTO items (id, code, names, type, base_unit) VALUES (${scrap}, 'SCR-1', ${JSON.stringify({ en: 'Steel scrap' })}::jsonb, 'scrap', 'kg')`;
    await sql`INSERT INTO parties (id, code, type, names) VALUES (${customer}, 'C1', 'customer', ${JSON.stringify({ en: 'BuildCo' })}::jsonb), (${supplier}, 'S1', 'supplier', ${JSON.stringify({ en: 'Metro Scrap' })}::jsonb)`;
    await run((tx) => createParameter(tx, { key: 'carbon', names: { en: 'Carbon' }, group: 'chemical', valueType: 'numeric', unit: '%', decimals: 3 }, { actor: chief }));
    await run((tx) => createParameter(tx, { key: 'yield_strength', names: { en: 'Yield strength' }, group: 'mechanical', valueType: 'numeric', unit: 'MPa', decimals: 0 }, { actor: chief }));
    const params = (await sql`SELECT id, key FROM qc_parameters`) as unknown as { id: string; key: string }[];
    const pid = (k: string) => params.find((p) => p.key === k)!.id;
    const made = await run((tx) => createTemplate(tx, {
      names: { en: 'TMT 16 mm' }, itemId: tmt, standardText: 'IS 1786:2008 Fe500D',
      lines: [{ parameterId: pid('carbon'), comparison: 'max', limitMax: '0.250' }, { parameterId: pid('yield_strength'), comparison: 'min', limitMin: '500' }],
    }, { actor: chief }));
    templateId = made.template.id;
  });
  afterAll(async () => {
    await sql?.end();
    if (!url) return;
    const admin = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });

  it('acceptance: failing value holds the batch and blocks dispatch; decision, approval, certificate, verify, tamper', async () => {
    const bad = await inspected('H-FAIL', '0.310', '540');
    const submitted = await run((tx) => submitInspection(tx, bad.id, { actor: lab }));
    expect(submitted.overall).toBe('fail');
    expect((await getBatch(bad.batchId, { tx: orm as never }))!.status).toBe('on_hold');
    expect(await code(run((tx) => assertDispatchable(tx, [{ itemId: tmt, batchId: bad.batchId, quantity: '100.000' }])))).toBe('dispatch_blocked' as never);
    // the technician cannot decide; the same person cannot decide on their own entry
    expect(await code(run((tx) => decideHold(tx, bad.id, { decision: 'release', reason: 'customer accepts deviation' }, { actor: lab })))).toBe('permission_denied');
    const sameUser = { ...chief, userId: lab.userId };
    expect(await code(run((tx) => decideHold(tx, bad.id, { decision: 'release', reason: 'customer accepts deviation' }, { actor: sameUser })))).toBe('separation_of_duties');
    const decided = await run((tx) => decideHold(tx, bad.id, { decision: 'reject', reason: 'carbon above limit' }, { actor: chief }));
    expect(decided.status).toBe('rejected');
    expect((await getBatch(bad.batchId, { tx: orm as never }))!.status).toBe('rejected');
    expect(await code(run((tx) => issueCertificate(tx, { inspectionId: bad.id, customerPartyId: customer }, { actor: chief })))).toBe('inspection_not_approved');

    const good = await inspected('H-OK', '0.200', '540');
    await run((tx) => submitInspection(tx, good.id, { actor: lab }));
    expect(await code(run((tx) => approveInspection(tx, good.id, {}, { actor: lab })))).toBe('permission_denied');
    await run((tx) => approveInspection(tx, good.id, {}, { actor: chief }));
    expect((await getBatch(good.batchId, { tx: orm as never }))!.status).toBe('released');
    expect(await code(run((tx) => issueCertificate(tx, { inspectionId: good.id }, { actor: lab })))).toBe('permission_denied');

    const cert = await run((tx) => issueCertificate(tx, { inspectionId: good.id, customerPartyId: customer, orderRef: 'PO-77' }, { actor: chief }));
    expect(cert).toMatchObject({ version: 1, status: 'valid', prevCertificateHash: '0'.repeat(64) });
    expect(cert.number).toMatch(/^CRT-\d{4}-\d{6}$/);
    expect(cert.content.totals).toEqual({ bundles: 2, pieces: 90, weightKg: '900.000' });
    const ok = await run((tx) => verifyCertificateToken(tx, cert.verifyToken));
    expect(ok).toMatchObject({ found: true, status: 'valid', authenticity: 'authentic', number: cert.number, heatNumber: 'H-OK' });
    // The public page shows the signing key fingerprint; no hashes, signatures, secrets or reason text for a valid certificate.
    expect(ok).toMatchObject({ revokedReason: null });
    expect(JSON.stringify(ok)).not.toMatch(/hash|signature|private|secret/i);
    expect(await run((tx) => verifyCertificateToken(tx, 'x'.repeat(22)))).toEqual({ found: false });

    // version immutability: the database refuses to change frozen content
    await expect(sql`UPDATE certificates SET content = '{}'::jsonb WHERE id = ${cert.id}`).rejects.toThrow(/frozen/);
    await expect(sql`DELETE FROM certificates WHERE id = ${cert.id}`).rejects.toThrow(/immutable/);

    // a correction issues version 2 and supersedes version 1; the chain continues
    const v2 = await run((tx) => supersedeCertificate(tx, cert.id, { reason: 'wrong order reference', orderRef: 'PO-78' }, { actor: chief }));
    expect(v2).toMatchObject({ number: cert.number, version: 2, status: 'valid', supersedesId: cert.id, prevCertificateHash: cert.contentHash });
    expect((await run((tx) => verifyCertificateToken(tx, cert.verifyToken)))).toMatchObject({ status: 'superseded', authenticity: 'authentic', currentVersion: 2 });
    expect(await code(run((tx) => supersedeCertificate(tx, cert.id, { reason: 'again please' }, { actor: chief })))).toBe('certificate_not_valid');

    // revoke is final
    expect(await code(run((tx) => revokeCertificate(tx, v2.id, { reason: 'x' }, { actor: chief })))).toBe('invalid_input');
    await run((tx) => revokeCertificate(tx, v2.id, { reason: 'issued in error' }, { actor: chief }));
    expect((await run((tx) => verifyCertificateToken(tx, v2.verifyToken)))).toMatchObject({ status: 'revoked', authenticity: 'authentic' });
    expect(await code(run((tx) => revokeCertificate(tx, v2.id, { reason: 'twice over' }, { actor: chief })))).toBe('certificate_revoked');

    // tamper: change one stored byte with the guard trigger switched off, as a database administrator could
    await sql`ALTER TABLE certificates DISABLE TRIGGER certificates_guard`;
    try {
      await sql`UPDATE certificates SET content = jsonb_set(content, '{batch,heatNumber}', '"H-OK2"') WHERE id = ${cert.id}`;
    } finally {
      await sql`ALTER TABLE certificates ENABLE TRIGGER certificates_guard`;
    }
    expect(await run((tx) => verifyCertificateToken(tx, cert.verifyToken))).toMatchObject({ found: true, authenticity: 'altered' });
    expect(await run((tx) => verifyCertificateToken(tx, v2.verifyToken))).toMatchObject({ authenticity: 'authentic' });
  });

  it('template versions are immutable and a new version leaves old inspections on the old one', async () => {
    await expect(sql`UPDATE qc_template_versions SET standard_text = 'x'`).rejects.toThrow(/immutable/);
    const before = await inspected('H-V1', '0.100', '560');
    const params = (await sql`SELECT id FROM qc_parameters WHERE key = 'carbon'`) as unknown as { id: string }[];
    await run((tx) => addTemplateVersion(tx, templateId, { standardText: 'IS 1786 v2', lines: [{ parameterId: params[0]!.id, comparison: 'max', limitMax: '0.100' }] }, { actor: chief }));
    expect((await getInspection(orm as never, before.id))!.templateVersion).toBe(1);
  });

  it('freezes the certificate footer setting at issue and prints it', async () => {
    const footer = { en: 'Disputes are subject to Addis Ababa courts.', am: 'አዲስ አበባ' };
    await sql`INSERT INTO app_settings (key, scope, scope_id, value) VALUES ('quality.certificate_footer', 'global', '', ${JSON.stringify(footer)}::text::jsonb)`;
    const insp = await inspected('H-FOOT', '0.050', '560');
    await run((tx) => submitInspection(tx, insp.id, { actor: lab }));
    await run((tx) => approveInspection(tx, insp.id, {}, { actor: chief }));
    const cert = await run((tx) => issueCertificate(tx, { inspectionId: insp.id }, { actor: chief }));
    expect(cert.content.footer).toEqual(footer);
    await sql`DELETE FROM app_settings WHERE key = 'quality.certificate_footer'`;
    expect(await run((tx) => verifyCertificateToken(tx, cert.verifyToken))).toMatchObject({ authenticity: 'authentic' });
  });

  it('signing key is created once, kept encrypted, and reused', async () => {
    const a = await run((tx) => loadSigner(tx, env));
    const b = await run((tx) => loadSigner(tx, env));
    expect(b.keyId).toBe(a.keyId);
    const row = (await sql`SELECT encrypted_private_key AS e FROM signing_keys WHERE active`) as unknown as { e: string }[];
    expect(row).toHaveLength(1);
    expect(row[0]!.e).not.toContain('PRIVATE KEY');
  });

  it('the health check reads the signing key state without changing it', async () => {
    const state = (e: Parameters<typeof signerState>[1]) => run((tx) => signerState(tx, e));
    expect(await state(env)).toBe('stored');
    expect(await state({ APP_SECRET: 'another-secret-that-did-not-encrypt-the-key' })).toBe('unreadable');
    expect(await state({})).toBe('missing');
    expect(await state({ ...env, CERT_SIGNING_PRIVATE_KEY: 'not a key' })).toBe('invalid');
    await sql`UPDATE signing_keys SET active = false`;
    expect(await state(env)).toBe('onFirstUse');
    expect((await sql`SELECT 1 FROM signing_keys WHERE active`).length).toBe(0);
    await sql`UPDATE signing_keys SET active = true`;
  });
});
