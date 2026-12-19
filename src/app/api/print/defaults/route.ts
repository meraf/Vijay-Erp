import { apiRoute } from '@/lib/api/route';
import { loadPrintDefaults } from '@/modules/print/server/defaults';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/print/defaults: copies, paper and document language the print dialog starts with. Needs `print.use`. */
export const GET = apiRoute({ permission: 'print.use' }, (c) => loadPrintDefaults(c.tx));
