import { apiFetch } from '@/lib/api/client';
import type { DayRow } from '../server/days';
import type { EmployeeRow } from '../server/employees';
import type { EmployeeOption } from '../server/lookups';
import type { PunchRow } from '../server/punches';
import type { SheetLine } from '../server/sheets';

export type { DayRow, EmployeeOption, EmployeeRow, PunchRow, SheetLine };
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export interface Named { id: string; names: Record<string, string>; active: boolean }
export interface ShiftRow extends Named { start: string; end: string; crossesMidnight: boolean; breakMinutes: number; graceMinutes: number | null }
export interface Reason { code: string; names: Record<string, string>; active: boolean }
export interface Holiday { id: string; date: string; names: Record<string, string> }
export interface Sheet { id: string; departmentId: string | null; workDate: string; shiftId: string; status: 'draft' | 'submitted' | 'approved' | 'rejected'; decisionNote: string | null; lineCount: number }

export type Query = Record<string, string | number | boolean | undefined | null>;
const clean = (q: Query) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Record<string, string | number | boolean>;
export const get = <T>(url: string, query: Query = {}) => apiFetch<T>(url, { query: clean(query) });
/** Database timestamps arrive as text such as `2026-12-23 08:00:00+00`. */
export const asDate = (value: string) => new Date(value.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
