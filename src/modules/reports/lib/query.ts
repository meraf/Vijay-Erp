import { z } from 'zod';
import type { FilterField } from './filter-fields';

/** Paging and sorting of the viewer; everything else in the query string is a report filter. */
export const viewQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(10).max(200).default(25),
  sort: z.string().trim().max(60).optional(),
  dir: z.enum(['asc', 'desc']).default('asc'),
});
export type ViewQuery = z.infer<typeof viewQuerySchema>;

export const exportQuerySchema = z.object({
  format: z.enum(['xlsx', 'csv', 'pdf']),
  locale: z.enum(['en', 'hi', 'am', 'om']).optional(),
  disposition: z.enum(['inline', 'attachment']).default('attachment'),
});

export const presetBodySchema = z.object({
  name: z.string().trim().min(1).max(60),
  filters: z.record(z.string().max(60), z.string().max(200)).refine((f) => Object.keys(f).length <= 30),
});

/** Maximum rows the viewer reads from one report; beyond it the answer says so and Excel has the rest. */
export const VIEW_ROW_LIMIT = 5000;

/** Raw filter values of a request, typed by the report's fields. Empty values and unknown keys are dropped. */
export function filtersFromParams(fields: readonly FilterField[], get: (key: string) => string | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = get(f.key)?.trim();
    if (!raw) continue;
    if (f.kind === 'boolean') {
      if (raw === 'true' || raw === 'false') out[f.key] = raw === 'true';
    } else if (f.kind === 'number') {
      const n = Number(raw);
      if (Number.isFinite(n)) out[f.key] = n;
    } else out[f.key] = raw;
  }
  return out;
}

/** Filter values as the screen keeps them (all strings) to a query string. */
export function filtersToParams(values: Record<string, string>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value.trim()) params.set(key, value.trim());
  return params;
}

export const activeFilterCount = (values: Record<string, string>) => Object.values(values).filter((v) => v.trim()).length;

/** Keeps only the values of known fields (a preset saved for an older version of a report). */
export function cleanPreset(fields: readonly FilterField[], values: Record<string, unknown>): Record<string, string> {
  const keys = new Set(fields.map((f) => f.key));
  return Object.fromEntries(Object.entries(values).filter(([k, v]) => keys.has(k) && typeof v === 'string' && v.trim()).map(([k, v]) => [k, String(v)]));
}
