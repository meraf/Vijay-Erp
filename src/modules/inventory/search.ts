import { withTx } from '@/db/client';
import type { SearchProvider } from '@/lib/registry-types';
import { localizedName } from '@/modules/masterdata/lib/names';
import { listLotsPage, listMovements, stockOverview } from './server/queries';

const MIN_CHARS = 2;
const LIMIT = 8;

/** Global search for stock: items (open the ledger), lots (open the item ledger) and movements (open the movement). All need `inventory.view`. */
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
  {
    id: 'inventory-lots',
    labelKey: 'inv.search.lots',
    permission: 'inventory.view',
    async search(q, ctx) {
      if (q.trim().length < MIN_CHARS) return [];
      const page = await withTx((tx) => listLotsPage(tx, { q: q.trim(), onlyOpen: false, page: 1, pageSize: LIMIT }));
      return page.rows.map((r) => ({ id: r.id, title: r.lotNo, subtitle: `${r.itemCode} · ${localizedName({ names: r.itemNames }, ctx.locale)}`, href: `/inventory/stock/${r.itemId}` }));
    },
  },
  {
    id: 'inventory-movements',
    labelKey: 'inv.search.movements',
    permission: 'inventory.view',
    async search(q, ctx) {
      if (q.trim().length < MIN_CHARS) return [];
      const page = await withTx((tx) => listMovements(tx, { q: q.trim(), dir: 'desc', page: 1, pageSize: LIMIT }));
      return page.rows.map((r) => ({ id: r.id, title: r.number, subtitle: `${r.itemCode} · ${localizedName({ names: r.itemNames }, ctx.locale)}`, href: `/inventory/movements/${r.id}` }));
    },
  },
];
