import { apiRoute } from '@/lib/api/route';
import { printAuditBody } from '@/modules/print/lib/schemas';
import { recordPrint } from '@/modules/print/server/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/print/audit { entityType, entityId, copies, locale, mode }: audits one print. Needs `print.use`. */
export const POST = apiRoute({ permission: 'print.use', body: printAuditBody, withTx: true }, (c) => recordPrint(c.tx, c.body, c));
