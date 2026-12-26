/** Shapes shared by the payroll services and screens. Money and quantities are decimal strings. */
import type { PayStep } from './engine';
import type { PeriodType } from './period';

export interface PayrollConfig {
  mode: 'half_up' | 'up' | 'down'; places: number; hoursPerDay: string; periodType: PeriodType;
  currencyDisplay: 'symbol' | 'code' | 'none'; secondApprover: boolean; currencyCode: string; currencySymbol: string;
}
export type Names = Record<string, string>;
export type RunStatus = 'draft' | 'calculated' | 'under_review' | 'approved' | 'locked';
export interface Exclusion { key: string; reason: string }
export interface Person { employeeId: string; code: string; names: Names }
export interface UnverifiedDay extends Person { key: string; workDate: string; flags: string[] }
export interface MissingEmployee extends Person { reason: 'no_profile' | 'no_end_date' }
export interface Unapplied extends Person { adjustmentId: string }
export interface RunTotals { employees: number; gross: string; deductions: string; net: string; employer: string; fingerprint: string }
export interface LineAttendance {
  regular: number; overtime: number; night: number; payableDays: string; periodDays: string;
  present?: number; leave?: number; holiday?: number; weeklyOff?: number; absent?: number;
}
export interface RunLine extends Person {
  gross: string; deductions: string; net: string; employer: string; attendance: LineAttendance; steps: PayStep[]; flags: string[];
  componentNames: Record<string, Names>;
  previous: { net: string; steps: PayStep[] } | null;
}
export interface PeriodRow {
  id: string; name: string; from: string; to: string; status: 'open' | 'processing' | 'approved' | 'locked';
  runId: string | null; runNumber: string | null; runStatus: RunStatus | null; net: string | null;
}
export interface RunRow {
  id: string; number: string; status: RunStatus; periodId: string; period: string; from: string; to: string;
  totals: Partial<RunTotals>; approvedBy: string | null; approvedAt: string | null; lockedAt: string | null;
}
export interface RunDetail {
  period: { id: string; name: string; from: string; to: string; status: PeriodRow['status']; ended: boolean };
  run: null | {
    id: string; number: string; status: RunStatus; totals: RunTotals; calculatedAt: string | null; lockedAt: string | null;
    calculatedBy: string | null; firstApprovedById: string | null; firstApprovedBy: string | null; approvedBy: string | null; approvedAt: string | null;
  };
  exclusions: Exclusion[];
  unverified: UnverifiedDay[];
  missing: MissingEmployee[];
  unapplied: Unapplied[];
  lines: RunLine[];
  previous: { number: string; net: string; removed: (Person & { net: string })[] } | null;
  config: PayrollConfig;
}
export interface AdjustmentRow extends Person {
  id: string; periodId: string; period: string; componentKey: string; componentNames: Names | null; amount: string; reason: string;
  adjustedOn: string; createdBy: string | null; approvedBy: string | null; closed: boolean;
}
export interface AdjustmentOptions { employees: (Person & { components: { key: string; names: Names }[] })[] }
