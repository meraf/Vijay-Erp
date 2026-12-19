import { serverEnv } from '@/config/env';
import { apiRoute } from '@/lib/api/route';
import { formatParams, numberFormatInput } from '../lib/formats';
import { listFormats, updateFormat } from './formats';

/** GET /api/numbering -> { formats, timeZone }: the ten editable formats with their next number. Needs `settings.view`. */
export const numberingListRoute = apiRoute({ permission: 'settings.view' }, async (c) => ({ formats: await listFormats(c.tx, c.now), timeZone: serverEnv().DEFAULT_TIMEZONE }));

/** PUT /api/numbering/<key> { prefix, template, reset }. Needs `settings.manage`; audited as `numbering.update`. */
export const numberingUpdateRoute = apiRoute({ permission: 'settings.manage', withTx: true, params: formatParams, body: numberFormatInput }, async (c) =>
  updateFormat(c.tx, c.params.key, c.body, { actor: c.actor, now: c.now, ip: c.ip === 'unknown' ? null : c.ip, mutationId: c.mutationId }));
