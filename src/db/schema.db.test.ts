import { readdirSync, readFileSync, statSync } from 'node:fs';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import postgres from 'postgres';
import ts from 'typescript';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as batches from './schema/batches';
import * as cameras from './schema/cameras';
import * as inventory from './schema/inventory';
import * as ocr from './schema/ocr';
import * as print from './schema/print';
import * as weighbridge from './schema/weighbridge';

/** Runs only with PG_TEST_URL set (all migrations applied). Writes nothing. */
const url = process.env.PG_TEST_URL;

const tables = [batches, cameras, inventory, ocr, print, weighbridge]
  .flatMap((m) => Object.values(m) as unknown[])
  .filter((t): t is PgTable => is(t, PgTable))
  .map((t) => getTableConfig(t));

const sqlType = (t: string) => t.toLowerCase().replace(/timestamp(\(\d\))? with time zone|timestamptz/, 'timestamptz')
  .replace('character varying', 'varchar').replace('character', 'char').replace(/, /g, ',').replace('bigserial', 'bigint').replace(/^serial$/, 'integer');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) return name === 'generated' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

/** Every sql`…` statement in the code, with same-file fragments expanded and values as parameters. */
function statements(path: string): { at: string; text: string }[] {
  const file = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: ts.TaggedTemplateExpression[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isTaggedTemplateExpression(node) && /^(sql|tx)(<.*>)?$/.test(node.tag.getText())) found.push(node);
    node.forEachChild(visit);
  };
  visit(file);
  // The `sql` constant of that name in the nearest enclosing block.
  const fragment = (from: ts.Node, name: string): ts.TaggedTemplateExpression | undefined => {
    for (let scope: ts.Node | undefined = from.parent; scope; scope = scope.parent) {
      if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue;
      for (const statement of scope.statements) {
        if (!ts.isVariableStatement(statement)) continue;
        for (const d of statement.declarationList.declarations) {
          if (d.name.getText() === name && d.initializer && ts.isTaggedTemplateExpression(d.initializer)) return d.initializer;
        }
      }
    }
    return undefined;
  };
  return found.map((node) => {
    let param = 0;
    const build = (e: ts.TaggedTemplateExpression, depth: number): string => {
      const t = e.template;
      if (ts.isNoSubstitutionTemplateLiteral(t)) return t.text;
      return t.templateSpans.reduce((out, span) => {
        const inner = ts.isIdentifier(span.expression) ? fragment(e, span.expression.text) : undefined;
        return out + (inner && depth < 4 ? build(inner, depth + 1) : `$${++param}`) + span.literal.text;
      }, t.head.text);
    };
    return { at: `${path}:${file.getLineAndCharacterOfPosition(node.pos).line + 1}`, text: build(node, 0) };
  }).filter((s) => /^\s*(select|insert|update|delete|with)\b/i.test(s.text));
}

describe.skipIf(!url)('database integrity (PostgreSQL)', () => {
  let pg: postgres.Sql;
  beforeAll(() => { pg = postgres(url!, { max: 1, onnotice: () => {} }); });
  afterAll(async () => { await pg.end(); });

  it('has every Drizzle table and column with the same type and nullability', async () => {
    const problems: string[] = [];
    for (const table of tables) {
      const real = await pg`SELECT attname AS name, format_type(atttypid, atttypmod) AS type, attnotnull AS "notNull"
        FROM pg_attribute WHERE attrelid = to_regclass(${table.name}) AND attnum > 0 AND NOT attisdropped`;
      const byName = new Map(real.map((r) => [String(r.name), r]));
      for (const column of table.columns) {
        const found = byName.get(column.name);
        const at = `${table.name}.${column.name}`;
        if (!found) { problems.push(`${at}: missing`); continue; }
        if (sqlType(column.getSQLType()) !== sqlType(String(found.type))) problems.push(`${at}: ${column.getSQLType()} / ${found.type}`);
        if (!column.primary && column.notNull !== found.notNull) problems.push(`${at}: nullability`);
      }
      for (const name of byName.keys()) if (!table.columns.some((c) => c.name === name)) problems.push(`${table.name}.${name}: not in schema`);
      const indexes = new Set((await pg`SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND tablename = ${table.name}`).map((r) => String(r.indexname)));
      for (const unique of table.uniqueConstraints) if (unique.name && !indexes.has(unique.name)) problems.push(`${table.name}: index ${unique.name}`);
      for (const index of table.indexes) if (index.config.name && !indexes.has(index.config.name)) problems.push(`${table.name}: index ${index.config.name}`);
    }
    expect(problems).toEqual([]);
  });

  it('names only tables and columns that exist in the raw SQL of the code', async () => {
    const problems: string[] = [];
    for (const { at, text } of sources('src').flatMap(statements)) {
      try {
        await pg.unsafe(`PREPARE integrity_check AS ${text}`);
        await pg.unsafe('DEALLOCATE integrity_check');
      } catch (e) {
        // Statements assembled at run time do not parse here; only unknown or ambiguous names are reported.
        const { code, message } = e as { code?: string; message: string };
        if (code && ['42703', '42P01', '42702', '42P10', '42803'].includes(code)) problems.push(`${at} ${message}`);
      }
    }
    expect(problems).toEqual([]);
  }, 60_000);

  it('refuses to truncate the ledger, evidence and record tables', async () => {
    const allowed: string[] = [];
    for (const table of ['audit_log', 'stock_movements', 'generated_documents', 'batch_status_events', 'attendance_punches', 'evidence_images', 'ocr_readings', 'ocr_confirmations', 'weighbridge_events', 'weighbridge_transactions', 'certificates', 'production_batches', 'payroll_runs']) {
      await pg.begin(async (tx) => {
        await tx.unsafe(`TRUNCATE ${table} CASCADE`);
        allowed.push(table);
        throw new Error('rollback');
      }).catch(() => undefined);
    }
    expect(allowed).toEqual([]);
  });
});
