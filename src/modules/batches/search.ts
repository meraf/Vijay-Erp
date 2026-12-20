import type { SearchProvider } from '@/lib/registry-types';
import { searchBatches } from './server/search';

/** Global search: batch, heat and bundle numbers (a scanned label code works too). Needs `batches.view`; hits open `/batches/<id>`. */
export const search: SearchProvider[] = [
  {
    id: 'batches',
    labelKey: 'batches.search.batch',
    permission: 'batches.view',
    async search(q, ctx) {
      const hits = await searchBatches(q, { locale: ctx.locale, limit: 8 });
      return hits.map((h) => ({ id: `${h.kind}:${h.id}`, title: h.number, subtitle: h.product, href: h.href }));
    },
  },
];
