import { withTx } from '@/db/client';
import type { SearchProvider } from '@/lib/registry-types';
import { localizedName } from '@/modules/masterdata/lib/names';
import { listEmployees } from './server/employees';

export const search: SearchProvider[] = [{
  id: 'employees',
  labelKey: 'employees.title',
  permission: 'hr.employees.view',
  async search(q, ctx) {
    if (q.trim().length < 2) return [];
    const page = await withTx((tx) => listEmployees(tx, { search: q.trim(), pageSize: 8 }));
    return page.items.map((e) => ({ id: e.id, title: localizedName(e, ctx.locale), subtitle: e.code, href: `/people/employees?q=${encodeURIComponent(e.code)}` }));
  },
}];
