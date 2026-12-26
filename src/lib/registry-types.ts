import type { z } from 'zod';
import type { Locale } from '@/modules/print/lib/types';

export type ColumnType = 'text' | 'integer' | 'quantity' | 'money' | 'date' | 'datetime' | 'boolean';
export interface ReportColumn {
  key: string;
  /** Full message key, e.g. 'inventory.stockReport.item'. */
  titleKey: string;
  /** Already translated title, for columns that only exist at run time (for example one per pay component). */
  title?: string;
  /** Decimal places shown to people, when the type's default is not right. */
  decimals?: number;
  type: ColumnType;
  align?: 'left' | 'center' | 'right';
  /** Sum this column into the totals row. Numeric types only. */
  total?: boolean;
  /** Approximate width in characters. Estimated when omitted. */
  width?: number;
}
export type ReportRow = Record<string, unknown>;
export interface ReportContext { locale: Locale; timeZone: string; userId: string | null }
export interface ReportDef<F = unknown> {
  id: string;
  titleKey: string;
  permission: string;
  /** Needed to download or print, when seeing the report is allowed more widely than taking it away. */
  exportPermission?: string;
  /** Files the report can be taken away as; all three when omitted. A very wide report leaves out `pdf`. */
  formats?: readonly ('xlsx' | 'csv' | 'pdf')[];
  /** Filters that must be chosen before the report means anything. */
  required?: readonly string[];
  /** Module key the report is listed under. */
  group: string;
  filters: z.ZodType<F>;
  columns: ReportColumn[];
  query(filters: F, ctx: ReportContext): AsyncIterable<ReportRow>;
}

// ---------------------------------------------------------------------------
// Convention-file registries (Step 01b). Modules export these from
// src/modules/<module>/{nav,header,settings,dashboard,search,permissions}.ts;
// scripts/build-registries.mjs collects them into src/generated/*.gen.ts.
// ---------------------------------------------------------------------------
import type { ComponentType, ReactNode } from 'react';

export type NavGroup = 'operations' | 'production' | 'quality' | 'people' | 'reports' | 'administration';

export interface NavItem {
  id: string;
  /** Full message key, e.g. 'nav.inventory'. */
  labelKey: string;
  /** Path without locale prefix, e.g. '/inventory'. */
  href: string;
  /** lucide-react icon name in PascalCase, e.g. 'Boxes'. */
  icon: string;
  group: NavGroup;
  order: number;
  /** Item is hidden unless the user holds this permission. */
  permission?: string;
}

export interface HeaderWidgetDef {
  id: string;
  order: number;
  Component: ComponentType;
}

export type SettingKind = 'text' | 'number' | 'boolean' | 'select' | 'translatable' | 'color' | 'image' | 'json';

export interface SettingOption {
  value: string;
  labelKey: string;
}

export interface SettingDef {
  /** Dotted key, e.g. 'inventory.low_stock_days'. */
  key: string;
  group: string;
  labelKey: string;
  descriptionKey?: string;
  kind: SettingKind;
  schema: z.ZodType;
  default: unknown;
  options?: SettingOption[];
  /** 'station' settings can differ per workstation (scale, printer); 'global' apply to the whole plant. */
  scope: 'global' | 'station';
  order: number;
}

export interface DashboardContext {
  locale: Locale;
  timeZone: string;
  userId: string | null;
  can(permission: string): boolean;
}

export interface DashboardWidgetDef<D = unknown> {
  id: string;
  titleKey: string;
  permission: string;
  size: 'sm' | 'md' | 'lg';
  order: number;
  load(ctx: DashboardContext): Promise<D>;
  render(data: D, ctx: DashboardContext): ReactNode;
}

export interface SearchHit {
  id: string;
  title: string;
  subtitle?: string;
  href: string;
}

export interface SearchProvider {
  id: string;
  /** Full message key of the result group heading. */
  labelKey: string;
  permission: string;
  search(q: string, ctx: DashboardContext): Promise<SearchHit[]>;
}

export interface PermissionDef {
  key: string;
  group: string;
  /** Full message key; falls back to 'permissions.<key>'. */
  labelKey?: string;
}
