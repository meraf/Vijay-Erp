import { createHash } from 'node:crypto';
import { MAX_CSV_BYTES, parseCsv, planItemImport, planPartyImport, type CsvKind, type ImportPlan, type OnExisting, type PlanRow } from '../lib/csv';
import { columnLabels, importWords } from '../lib/messages';
import type { ItemData, ItemRecord, PartyRecord } from '../lib/types';
import { listItemCategories } from './categories';
import { MasterdataError } from './errors';
import { allItems, insertItem, updateItemRow } from './items';
import { allParties, insertParty, updatePartyRow } from './parties';
import { audit, type Ctx, type Executor } from './shared';
import { unitMap } from './units';

export interface ImportResult {
  kind: CsvKind;
  committed: boolean;
  counts: Record<'create' | 'update' | 'unchanged' | 'error', number>;
  fileErrors: ImportPlan<unknown>['fileErrors'];
  ignoredColumns: string[];
  /** Rows with a problem, then the other rows (capped), so a preview stays small. */
  rows: { row: number; code: string; action: PlanRow<unknown>['action']; errors: PlanRow<unknown>['errors'] }[];
}

const PREVIEW_ROWS = 300;
const byUpper = <T extends { code: string }>(list: readonly T[]) => new Map(list.map((r) => [r.code.toUpperCase(), r]));

function summarise(kind: CsvKind, plan: ImportPlan<unknown>, committed: boolean): ImportResult {
  const bad = plan.rows.filter((r) => r.action === 'error');
  const rest = plan.rows.filter((r) => r.action !== 'error');
  return {
    kind, committed, counts: plan.counts, fileErrors: plan.fileErrors, ignoredColumns: plan.ignoredColumns,
    rows: [...bad, ...rest].slice(0, PREVIEW_ROWS).map((r) => ({ row: r.row, code: r.code, action: r.action, errors: r.errors })),
  };
}

/**
 * Reads the CSV, checks every row and returns what would happen. With `commit` it also writes, in the caller's
 * transaction, all or nothing: a single bad row (or file problem) writes nothing and answers `import_has_errors`.
 */
export async function importCsv(tx: Executor, kind: CsvKind, text: string, opts: { commit: boolean; onExisting: OnExisting }, ctx: Ctx): Promise<ImportResult> {
  if (Buffer.byteLength(text, 'utf8') > MAX_CSV_BYTES) throw new MasterdataError('file_too_large', { maxBytes: MAX_CSV_BYTES }, 413);
  const { rows: table } = parseCsv(text);
  const common = { labels: columnLabels(), words: importWords(), onExisting: opts.onExisting };
  let plan: ImportPlan<unknown>;
  let apply: (() => Promise<void>) | null = null;

  if (kind === 'items') {
    const existing = byUpper<ItemRecord>(await allItems(tx));
    const typed = planItemImport(table, { ...common, units: await unitMap(tx), categories: await listItemCategories(tx), existing });
    plan = typed;
    apply = async () => {
      for (const r of typed.rows) {
        if (!r.data) continue;
        if (r.action === 'create') await insertItem(tx, r.data.data, r.data.active ?? true);
        else if (r.action === 'update' && r.id) await updateItemRow(tx, r.id, keepCode(r.data.data, existing.get(r.data.data.code.toUpperCase())), r.data.active);
      }
    };
  } else {
    const existing = byUpper<PartyRecord>(await allParties(tx));
    const typed = planPartyImport(table, { ...common, existing });
    plan = typed;
    apply = async () => {
      for (const r of typed.rows) {
        if (!r.data) continue;
        if (r.action === 'create') await insertParty(tx, r.data.data, r.data.active ?? true);
        else if (r.action === 'update' && r.id) await updatePartyRow(tx, r.id, r.data.data, r.data.active);
      }
    };
  }

  const blocked = plan.fileErrors.length > 0 || plan.counts.error > 0;
  if (!opts.commit) return summarise(kind, plan, false);
  if (blocked) throw new MasterdataError('import_has_errors', { count: plan.counts.error || plan.fileErrors.length, issues: summarise(kind, plan, false).rows.slice(0, 20) }, 422);
  if (plan.counts.create + plan.counts.update === 0) return summarise(kind, plan, true);

  await apply();
  const touched = plan.rows.filter((r) => r.action === 'create' || r.action === 'update');
  await audit(tx, ctx, {
    action: 'masterdata.import', entityType: kind === 'items' ? 'item' : 'party', entityId: createHash('sha256').update(text).digest('hex').slice(0, 32),
    summary: { kind, created: plan.counts.create, updated: plan.counts.update, unchanged: plan.counts.unchanged, codes: touched.slice(0, 500).map((r) => `${r.action}:${r.code}`) },
  });
  return summarise(kind, plan, true);
}

/** Legacy codes keep their original letter case on update. */
const keepCode = (data: ItemData, old: ItemRecord | undefined): ItemData => (old && old.code.toLowerCase() === data.code.toLowerCase() ? { ...data, code: old.code } : data);
