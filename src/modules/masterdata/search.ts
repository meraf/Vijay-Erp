import { withTx } from '@/db/client';
import type { SearchProvider } from '@/lib/registry-types';
import { localizedName } from './lib/names';
import { listItems } from './server/items';
import { listParties } from './server/parties';

const MIN_CHARS = 2;
const LIMIT = 8;

/** Global search: items and parties (active ones, by code or name). Needs `masterdata.view`; parties show no contact data. */
export const search: SearchProvider[] = [
  {
    id: 'masterdata-items',
    labelKey: 'masterdata.search.items',
    permission: 'masterdata.view',
    async search(q, ctx) {
      if (q.trim().length < MIN_CHARS) return [];
      const page = await withTx((tx) => listItems(tx, { q: q.trim(), status: 'active', sort: 'code', dir: 'asc', page: 1, pageSize: LIMIT }));
      return page.rows.map((r) => ({ id: r.id, title: localizedName(r, ctx.locale), subtitle: r.code, href: `/masterdata/items?q=${encodeURIComponent(r.code)}` }));
    },
  },
  {
    id: 'masterdata-parties',
    labelKey: 'masterdata.search.parties',
    permission: 'masterdata.view',
    async search(q, ctx) {
      if (q.trim().length < MIN_CHARS) return [];
      const page = await withTx((tx) => listParties(tx, { q: q.trim(), status: 'active', sort: 'code', dir: 'asc', page: 1, pageSize: LIMIT }));
      return page.rows.map((r) => ({ id: r.id, title: localizedName(r, ctx.locale), subtitle: r.code, href: `/masterdata/parties?q=${encodeURIComponent(r.code)}` }));
    },
  },
];
