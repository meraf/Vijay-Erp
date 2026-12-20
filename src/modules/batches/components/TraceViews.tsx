'use client';

import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { flowLayout, FLOW } from '../lib/screen-logic';
import type { Flow, TraceNode } from '../lib/trace-graph';

const kindClass: Record<string, string> = {
  batch: 'border-primary bg-primary/10', lot: 'border-info bg-info-soft', dispatch: 'border-success bg-success-soft', customer: 'border-success bg-success-soft',
  supplier: 'border-border-strong bg-muted', source: 'border-border-strong bg-muted', receipt: 'border-border bg-card', consumption: 'border-border bg-card', group: 'border-border bg-card',
};

function Node({ node, depth }: { node: TraceNode; depth: number }) {
  const t = useTranslations();
  const [open, setOpen] = useState(depth < 2);
  const has = node.children.length > 0;
  const head = (
    <span className={`flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 ${node.reversed ? 'line-through opacity-60' : ''}`}>
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t(node.labelKey as never)}</span>
      {node.title ? (node.href ? <Link href={node.href} className="break-all font-mono text-sm font-semibold underline underline-offset-4">{node.title}</Link> : <span className="break-all font-mono text-sm font-semibold">{node.title}</span>) : null}
      {node.subtitle ? <span className="break-words text-sm text-muted-foreground">{node.subtitle}</span> : null}
      {node.qty ? <span className="text-sm tabular-nums">{node.qty.value} {node.qty.unit}</span> : null}
      {node.reversed ? <span className="text-xs">{t('trace.reversed')}</span> : null}
    </span>
  );
  return (
    <li>
      <div className={`flex items-start gap-1 rounded-lg border p-2 ${kindClass[node.kind] ?? 'border-border'}`}>
        {has ? (
          <button type="button" aria-expanded={open} aria-label={open ? t('bat.trace.collapse') : t('bat.trace.expand')} onClick={() => setOpen(!open)} className="grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted">
            <ChevronRight aria-hidden="true" className={`size-5 transition-transform ${open ? 'rotate-90 rtl:-rotate-90' : 'rtl:rotate-180'}`} />
          </button>
        ) : <span className="size-11 shrink-0" aria-hidden="true" />}
        <div className="flex min-h-11 min-w-0 flex-1 items-center">{head}</div>
      </div>
      {has && open ? <ul className="ms-4 mt-1 flex flex-col gap-1 border-s border-border ps-3 sm:ms-8">{node.children.map((c) => <Node key={c.id} node={c} depth={depth + 1} />)}</ul> : null}
    </li>
  );
}

export function TraceTree({ roots }: { roots: TraceNode[] }) {
  return <ul className="flex flex-col gap-2">{roots.map((r) => <Node key={r.id} node={r} depth={0} />)}</ul>;
}

/** Left-to-right flow as inline SVG: scrolls sideways inside its own box on phones, never the page. */
export function TraceFlow({ flow, rtl }: { flow: Flow; rtl: boolean }) {
  const t = useTranslations();
  const layout = useMemo(() => flowLayout(flow, rtl), [flow, rtl]);
  const nodes = new Map(flow.nodes.map((n) => [n.id, n]));
  if (flow.nodes.length <= 1) return <p className="text-sm text-muted-foreground">{t('bat.trace.flowEmpty')}</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card" tabIndex={0} role="region" aria-label={t('bat.trace.flowLabel')}>
      <svg width={layout.width} height={layout.height} viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={t('bat.trace.flowLabel')} className="block min-w-full text-foreground">
        <defs><marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="currentColor" opacity="0.6" /></marker></defs>
        {layout.edges.map((e) => (
          <g key={`${e.from}>${e.to}`}>
            <path d={e.d} fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.5" markerEnd="url(#arrow)" />
            {e.qty ? <text x={e.mx} y={e.my - 4} textAnchor="middle" fontSize="11" fill="currentColor" className="tabular-nums">{e.qty}</text> : null}
          </g>
        ))}
        {layout.boxes.map((b) => {
          const n = nodes.get(b.id)!;
          const tip = `${t(n.labelKey as never)}: ${n.title}`;
          const inner = (
            <g>
              <rect x={b.x} y={b.y} width={FLOW.nodeW} height={FLOW.nodeH} rx="8" className={n.kind === 'batch' ? 'fill-primary/15 stroke-primary' : 'fill-muted stroke-border-strong'} strokeWidth="1.5" />
              <text x={b.x + 10} y={b.y + 20} fontSize="10" fill="currentColor" opacity="0.7">{t(n.labelKey as never)}</text>
              <text x={b.x + 10} y={b.y + 39} fontSize="13" fontWeight="600" fill="currentColor" className="font-mono">{n.title.length > 20 ? `${n.title.slice(0, 19)}…` : n.title}</text>
              <title>{tip}</title>
            </g>
          );
          return n.href ? <a key={b.id} href={n.href}>{inner}</a> : <g key={b.id}>{inner}</g>;
        })}
      </svg>
    </div>
  );
}

/** Flat rows for the CSV export: depth, kind caption, title, subtitle, quantity. */
export function flattenTree(roots: TraceNode[], caption: (key: string) => string): string[][] {
  const out: string[][] = [];
  const walk = (n: TraceNode, depth: number) => {
    out.push([String(depth), caption(n.labelKey), n.title, n.subtitle ?? '', n.qty ? `${n.qty.value} ${n.qty.unit}` : '']);
    n.children.forEach((c) => walk(c, depth + 1));
  };
  roots.forEach((r) => walk(r, 0));
  return out;
}
