import { withTx } from '@/db/client';
import type { SearchProvider } from '@/lib/registry-types';
import { localizedName } from '@/modules/masterdata/lib/names';
import { stockOverview } from './server/queries';

const MIN_CHARS = 2;
const LIMIT = 8;

/** Global search: stock lines by item code or name. Needs `inventory.view`; a hit opens the item ledger. */
export const search: SearchProvider[] = [
  {
    id: 'inventory-stock',
    labelKey: 'inv.search.items',
    permission: 'inventory.view',
    async search(q, ctx) {
      if (q.trim().length < MIN_CHARS) return [];
      const page = await withTx((tx) => stockOverview(tx, { q: q.trim(), level: 'all', sort: 'code', dir: 'asc', page: 1, pageSize: LIMIT }));
      return page.rows.map((r) => ({ id: r.itemId, title: localizedName(r, ctx.locale), subtitle: r.code, href: `/inventory/stock/${r.itemId}` }));
    },
  },
];
