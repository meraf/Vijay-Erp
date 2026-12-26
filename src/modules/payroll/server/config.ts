import { getSettingsBundle } from '@/modules/settings/server';
import { LOCALIZATION_KEYS, DEFAULT_LOCALIZATION } from '@/modules/settings/lib/schemas';
import type { Executor } from '@/modules/inventory/server/sql';
import { PAYROLL_DEFAULTS } from '../settings';
import type { PayrollConfig } from '../lib/types';

export async function payrollConfig(tx: Executor): Promise<PayrollConfig> {
  const names = Object.keys(PAYROLL_DEFAULTS) as (keyof typeof PAYROLL_DEFAULTS)[];
  const v = await getSettingsBundle(tx, [...names.map((n) => `payroll.${n}`), LOCALIZATION_KEYS.currencyCode, LOCALIZATION_KEYS.currencySymbol]);
  const get = <T>(n: keyof typeof PAYROLL_DEFAULTS) => (v[`payroll.${n}`] ?? PAYROLL_DEFAULTS[n]) as T;
  return {
    mode: get('rounding_mode'), places: get('rounding_places'), hoursPerDay: get('hours_per_day'), periodType: get('period_type'),
    currencyDisplay: get('currency_display'), secondApprover: get('second_approver'),
    currencyCode: (v[LOCALIZATION_KEYS.currencyCode] as string) ?? DEFAULT_LOCALIZATION.currencyCode,
    currencySymbol: (v[LOCALIZATION_KEYS.currencySymbol] as string) ?? DEFAULT_LOCALIZATION.currencySymbol,
  };
}
