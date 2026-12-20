import { apiRoute } from '@/lib/api/route';
import { listHeldBatches } from './held';

/** GET /api/quality/held: batches on hold with ageing. Needs `quality.view`. */
export const heldListRoute = apiRoute({ permission: 'quality.view' }, (c) => listHeldBatches(c.tx));
