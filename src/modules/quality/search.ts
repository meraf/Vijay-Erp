import { db } from '@/db/client';
import type { SearchProvider } from '@/lib/registry-types';
import { rows, sql, type Executor } from '@/modules/inventory/server/sql';

const ex = () => db as unknown as Executor;
const like = (q: string) => `%${q.trim().replace(/[\\%_]/g, '\\$&')}%`;

export const search: SearchProvider[] = [
  {
    id: 'quality-certificates', labelKey: 'quality.search.certificates', permission: 'quality.view',
    async search(q) {
      const hits = await rows<{ id: string; number: string; version: number; token: string }>(ex(), sql`
        SELECT id, number, version, verify_token AS token FROM certificates WHERE number ILIKE ${like(q)} ORDER BY issued_at DESC LIMIT 8`);
      return hits.map((h) => ({ id: h.id, title: h.number, subtitle: `v${h.version}`, href: `/verify/${h.token}` }));
    },
  },
  {
    id: 'quality-inspections', labelKey: 'quality.search.inspections', permission: 'quality.view',
    async search(q) {
      const hits = await rows<{ id: string; number: string; batchNo: string }>(ex(), sql`
        SELECT i.id, i.number, b.batch_no AS "batchNo" FROM qc_inspections i JOIN production_batches b ON b.id = i.batch_id
        WHERE i.number ILIKE ${like(q)} OR b.batch_no ILIKE ${like(q)} ORDER BY i.created_at DESC LIMIT 8`);
      return hits.map((h) => ({ id: h.id, title: h.number, subtitle: h.batchNo, href: `/quality/inspections/${h.id}` }));
    },
  },
];
