import type { Actor } from '@/modules/inventory/lib/types';
import type { Names } from '@/modules/masterdata/lib/names';
import type { Comparison, ValueResult } from './evaluate';

export type { Actor, Names, Comparison, ValueResult };

export const PARAM_GROUPS = ['chemical', 'mechanical', 'physical', 'other'] as const;
export type ParamGroup = (typeof PARAM_GROUPS)[number];
export const VALUE_TYPES = ['numeric', 'text', 'pass_fail', 'computed'] as const;
export type ValueType = (typeof VALUE_TYPES)[number];
export const COMPARISONS = ['min', 'max', 'range', 'reported_only', 'equals'] as const;
export const DECISIONS = ['release', 'reject', 'rework'] as const;
export type Decision = (typeof DECISIONS)[number];
export type InspectionStatus = 'entered' | 'submitted' | 'approved' | 'rejected';
export type Overall = 'pass' | 'fail' | 'pending';

export const MAX_SAMPLES = 20;
export const SETTING_KEYS = {
  separationOfDuties: 'quality.separation_of_duties', certificateFooter: 'quality.certificate_footer', defaultStandardText: 'quality.default_standard_text',
  verifyBaseUrl: 'quality.verify_base_url',
} as const;
export interface QualitySettings { separationOfDuties: boolean; certificateFooter: Names; defaultStandardText: string; verifyBaseUrl: string }
export const DEFAULT_QUALITY_SETTINGS: QualitySettings = { separationOfDuties: true, certificateFooter: {}, defaultStandardText: '', verifyBaseUrl: '' };
/** Empty, or the public address (head office) that certificate QR codes should open. */
export const VERIFY_URL = /^$|^https?:\/\/[^\s/?#]+[^\s?#]*$/;

/** Roles told when a test fails. */
export const FAIL_NOTIFY_ROLES = ['quality_technician', 'qc_manager'] as const;

/** One line of a frozen template version (`qc_template_versions.parameters`). Self-contained so old inspections never change. */
export interface FrozenParam {
  parameterId: string;
  key: string;
  names: Names;
  group: ParamGroup;
  valueType: ValueType;
  unit: string | null;
  decimals: number;
  formula: string | null;
  comparison: Comparison;
  limitMin: string | null;
  limitMax: string | null;
  expectedText: string | null;
  sort: number;
}

/** Thrown for every business-rule failure. `code` is translated client-side as `quality.errors.<code>`. */
export class QualityError extends Error {
  constructor(public readonly code: string, public readonly params: Record<string, unknown> = {}, public readonly status = 422) {
    super(code);
    this.name = 'QualityError';
  }
}

export interface ParameterRow {
  id: string; key: string; names: Names; group: ParamGroup; valueType: ValueType; unit: string | null; decimals: number; formula: string | null; createdAt: string;
}
export interface TemplateRow {
  id: string; names: Names; itemId: string | null; categoryId: string | null; active: boolean; latestVersion: number | null;
}
export interface TemplateVersionRow {
  id: string; templateId: string; version: number; standardText: string; parameters: FrozenParam[]; createdBy: string | null; createdAt: string;
}
export interface InspectionRow {
  id: string; number: string; batchId: string; templateVersionId: string; sampleRefs: string | null; status: InspectionStatus; overall: Overall;
  enteredBy: string; submittedAt: string | null; approvedBy: string | null; approvedAt: string | null; createdAt: string;
}
export interface InspectionValueRow {
  id: string; inspectionId: string; parameterId: string; key: string; sampleNo: number; rawValue: string; numericValue: string | null; result: ValueResult;
}
export interface InspectionDetail extends InspectionRow {
  batchNo: string; templateId: string; templateVersion: number; standardText: string; parameters: FrozenParam[]; values: InspectionValueRow[];
  decisions: { id: string; decision: Decision; reason: string; decidedBy: string; decidedAt: string }[];
  missing: { sampleNo: number; key: string }[];
}
