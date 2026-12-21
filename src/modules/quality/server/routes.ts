import { apiRoute } from '@/lib/api/route';
import { contentDisposition } from '@/modules/print/lib/filename';
import { LOCALES, type Locale } from '@/modules/print/lib/types';
import { LOCALIZATION_KEYS } from '@/modules/settings/lib/schemas';
import { getSetting, setSetting } from '@/modules/settings/server';
import { activeBody, certificateListQuery, idParams, inspectionListQuery, parameterListQuery, pdfQuery, qualitySettingsBody, templateListQuery, tokenParams } from '../lib/api-schemas';
import { issueCertificateSchema, revokeCertificateSchema, supersedeCertificateSchema } from '../lib/certificate';
import { SETTING_KEYS, QualityError } from '../lib/types';
import { certificateDocument } from './certificate-document';
import { checkCertificate, issueCertificate, listCertificates, revokeCertificate, supersedeCertificate, verifyCertificateToken } from './certificates';
import { approveInspection, decideHold } from './review';
import { createInspection, getInspection, listInspections, saveInspectionValues, submitInspection } from './inspections';
import { addTemplateVersion, createTemplate, getTemplate, importExampleTemplate, listTemplates, listTemplateVersions, setTemplateActive } from './templates';
import { createParameter, deleteParameter, getParameter, listParameters, updateParameter } from './parameters';
import { loadQualitySettings } from './settings';
import { db } from '@/db/client';
import { z } from 'zod';

/**
 * Every handler runs through `apiRoute` (session, permission, zod, idempotency via `X-Client-Mutation-Id`, one transaction for writes,
 * `{ ok, data | error }` envelope). The services check the permission again. Failures are `QualityError`s, shown as `quality.errors.<code>`.
 */
const VIEW = { permission: 'quality.view' } as const;
const write = (permission: string) => ({ permission, withTx: true }) as const;
const ctxOf = (c: { actor: { userId: string | null; label: string; can: (p: string) => boolean }; now: Date }) => ({ actor: c.actor, now: c.now });
const notFound = (code: string) => new QualityError(code, {}, 404);

// ---------- parameters ----------
export const parametersListRoute = apiRoute({ ...VIEW, query: parameterListQuery }, async (c) => {
  const search = c.query.search?.toLowerCase();
  return (await listParameters(c.tx)).filter((p) => (!c.query.group || p.group === c.query.group) && (!search || p.key.includes(search) || Object.values(p.names).some((n) => n?.toLowerCase().includes(search))));
});
export const parameterCreateRoute = apiRoute({ ...write('quality.templates'), body: z.unknown(), successStatus: 201 }, (c) => createParameter(c.tx, c.body, ctxOf(c)));
export const parameterUpdateRoute = apiRoute({ ...write('quality.templates'), params: idParams, body: z.unknown() }, (c) => updateParameter(c.tx, c.params.id, c.body, ctxOf(c)));
export const parameterDeleteRoute = apiRoute({ ...write('quality.templates'), params: idParams }, async (c) => { await deleteParameter(c.tx, c.params.id, ctxOf(c)); return { deleted: true }; });
export const parameterGetRoute = apiRoute({ ...VIEW, params: idParams }, async (c) => (await getParameter(c.tx, c.params.id)) ?? Promise.reject(notFound('parameter_not_found')));

// ---------- templates ----------
export const templatesListRoute = apiRoute({ ...VIEW, query: templateListQuery }, (c) => listTemplates(c.tx, { itemId: c.query.itemId, categoryId: c.query.categoryId, activeOnly: c.query.activeOnly }));
export const templateGetRoute = apiRoute({ ...VIEW, params: idParams }, async (c) => {
  const template = await getTemplate(c.tx, c.params.id);
  if (!template) throw notFound('template_not_found');
  return { template, versions: await listTemplateVersions(c.tx, template.id) };
});
export const templateCreateRoute = apiRoute({ ...write('quality.templates'), body: z.unknown(), successStatus: 201 }, (c) => createTemplate(c.tx, c.body, ctxOf(c)));
export const templateVersionRoute = apiRoute({ ...write('quality.templates'), params: idParams, body: z.unknown(), successStatus: 201 }, (c) => addTemplateVersion(c.tx, c.params.id, c.body, ctxOf(c)));
export const templateActiveRoute = apiRoute({ ...write('quality.templates'), params: idParams, body: activeBody }, (c) => setTemplateActive(c.tx, c.params.id, c.body.active, ctxOf(c)));
export const templateExampleRoute = apiRoute({ ...write('quality.templates'), body: z.unknown(), successStatus: 201 }, (c) => importExampleTemplate(c.tx, c.body, ctxOf(c)));

// ---------- inspections ----------
export const inspectionsListRoute = apiRoute({ ...VIEW, query: inspectionListQuery }, (c) => listInspections(c.tx, c.query));
export const inspectionGetRoute = apiRoute({ ...VIEW, params: idParams }, async (c) => {
  const inspection = await getInspection(c.tx, c.params.id);
  if (!inspection) throw notFound('inspection_not_found');
  const certificates = await listCertificates(c.tx, { inspectionId: inspection.id, limit: 50 });
  return { inspection, certificates: certificates.items };
});
export const inspectionCreateRoute = apiRoute({ ...write('quality.enter'), body: z.unknown(), successStatus: 201 }, (c) => createInspection(c.tx, c.body, ctxOf(c)));
export const inspectionValuesRoute = apiRoute({ ...write('quality.enter'), params: idParams, body: z.unknown() }, (c) => saveInspectionValues(c.tx, c.params.id, c.body, ctxOf(c)));
export const inspectionSubmitRoute = apiRoute({ ...write('quality.enter'), params: idParams }, (c) => submitInspection(c.tx, c.params.id, ctxOf(c)));
export const inspectionApproveRoute = apiRoute({ ...write('quality.approve'), params: idParams, body: z.unknown() }, (c) => approveInspection(c.tx, c.params.id, c.body, ctxOf(c)));
export const inspectionDecideRoute = apiRoute({ ...write('quality.decide'), params: idParams, body: z.unknown() }, (c) => decideHold(c.tx, c.params.id, c.body, ctxOf(c)));

// ---------- certificates ----------
export const certificatesListRoute = apiRoute({ ...VIEW, query: certificateListQuery }, (c) => listCertificates(c.tx, c.query));
export const certificateGetRoute = apiRoute({ ...VIEW, params: idParams }, async (c) => {
  const { certificate, authenticity, reasons } = await checkCertificate(c.tx, c.params.id);
  const { publicKey: _publicKey, ...row } = certificate;
  void _publicKey;
  return { certificate: row, authenticity, reasons: c.actor.can('quality.certificates') ? reasons : [] };
});
export const certificateIssueRoute = apiRoute({ ...write('quality.certificates'), body: issueCertificateSchema, successStatus: 201 }, (c) => issueCertificate(c.tx, c.body, ctxOf(c)));
export const certificateSupersedeRoute = apiRoute({ ...write('quality.certificates'), params: idParams, body: supersedeCertificateSchema, successStatus: 201 }, (c) => supersedeCertificate(c.tx, c.params.id, c.body, ctxOf(c)));
export const certificateRevokeRoute = apiRoute({ ...write('quality.revoke'), params: idParams, body: revokeCertificateSchema }, (c) => revokeCertificate(c.tx, c.params.id, c.body, ctxOf(c)));

export const certificatePdfRoute = apiRoute(
  { ...VIEW, params: idParams, query: pdfQuery, rateLimit: { limit: 60, windowSeconds: 300, per: 'user', name: 'quality.certificate.pdf' } },
  async (c) => {
    const { certificate } = await checkCertificate(c.tx, c.params.id);
    const asked = c.query.locale ?? c.user.locale;
    const locale = ((LOCALES as readonly string[]).includes(asked) ? asked : 'en') as Locale;
    const zone = await getSetting<string>(db as never, LOCALIZATION_KEYS.timeZone);
    const pdf = await certificateDocument(c.tx, certificate, {
      locale, timeZone: typeof zone === 'string' && zone ? zone : undefined,
      copies: c.query.copies === 2 ? 2 : 1, paper: c.query.paper ?? 'A4', userId: c.user.id,
    });
    return new Response(new Blob([new Uint8Array(pdf)]).stream(), {
      headers: {
        'Content-Type': 'application/pdf', 'Content-Disposition': contentDisposition(`${certificate.number}-v${certificate.version}.pdf`, c.query.disposition ?? 'inline'),
        'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      },
    });
  },
);

// ---------- settings ----------
export const settingsGetRoute = apiRoute(VIEW, (c) => loadQualitySettings(c.tx));
export const settingsSaveRoute = apiRoute({ ...write('settings.manage'), body: qualitySettingsBody }, async (c) => {
  await setSetting(c.tx, SETTING_KEYS.separationOfDuties, c.body.separationOfDuties, ctxOf(c));
  return loadQualitySettings(c.tx);
});

// ---------- public ----------
/** GET /api/verify/[token]: no session. 30 checks per minute per address, counted in the database. Answers carry no internals. */
export const verifyRoute = apiRoute(
  { auth: 'public', params: tokenParams, rateLimit: { limit: 30, windowSeconds: 60, per: 'ip', name: 'verify' } },
  async (c) => {
    const result = await verifyCertificateToken(c.tx, c.params.token);
    if (!result.found) throw new QualityError('certificate_not_found', {}, 404);
    return result;
  },
);
