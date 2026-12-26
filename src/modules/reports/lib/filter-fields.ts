import { z } from 'zod';

export type FilterField =
  | { key: string; kind: 'enum'; options: string[] }
  | { key: string; kind: 'boolean' | 'date' | 'uuid' | 'number' }
  /** A record chosen by name; `lookup` says which list. */
  | { key: string; kind: 'lookup'; lookup: string }
  | { key: string; kind: 'text'; max?: number };

type Json = { type?: string; enum?: unknown[]; format?: string; pattern?: string; maxLength?: number; lookup?: string; anyOf?: Json[]; oneOf?: Json[] };

const DAY = '\\d{4}-\\d{2}-\\d{2}';

function resolve(prop: Json): Json {
  const branches = prop.anyOf ?? prop.oneOf;
  return branches ? (branches.find((b) => b.type !== 'null') ?? prop) : prop;
}

/** Builds the filter bar of a report from its zod schema: one field per top-level property. */
export function filterFields(schema: z.ZodType): FilterField[] {
  let json: { properties?: Record<string, Json> };
  try {
    json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as typeof json;
  } catch {
    return [];
  }
  return Object.entries(json.properties ?? {}).map(([key, raw]): FilterField => {
    const p = resolve(raw);
    const lookup = p.lookup ?? raw.lookup;
    if (lookup) return { key, kind: 'lookup', lookup };
    if (Array.isArray(p.enum) && p.enum.length) return { key, kind: 'enum', options: p.enum.map(String) };
    if (p.type === 'boolean') return { key, kind: 'boolean' };
    if (p.type === 'integer' || p.type === 'number') return { key, kind: 'number' };
    if (p.format === 'date' || p.pattern?.includes(DAY)) return { key, kind: 'date' };
    if (p.format === 'uuid') return { key, kind: 'uuid' };
    return { key, kind: 'text', max: p.maxLength };
  });
}
