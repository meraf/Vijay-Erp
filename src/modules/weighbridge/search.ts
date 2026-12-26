import type { SearchProvider } from '@/lib/registry-types';
import { searchWeighbridge, type WeighbridgeSearchHit } from './server/summary';

const provider = (kind: WeighbridgeSearchHit['kind']): SearchProvider => ({
  id: `weighbridge-${kind}`,
  labelKey: `weighbridge.search.${kind}`,
  permission: 'weighbridge.view',
  async search(q, ctx) {
    const hits = await searchWeighbridge(q, { locale: ctx.locale });
    return hits.filter((h) => h.kind === kind).map((h) => (kind === 'vehicle'
      ? { id: h.id, title: h.number, href: h.href }
      : { id: h.id, title: h.number, subtitle: h.label, href: h.href }));
  },
});

export const search: SearchProvider[] = [provider('transaction'), provider('vehicle')];
