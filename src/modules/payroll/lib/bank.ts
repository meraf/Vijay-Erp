/** Bank details of one employee and the admin-defined layout of the bank upload file. Pure. */
import { z } from 'zod';

export const bankAccount = z.object({
  accountNumber: z.string().trim().min(3).max(60),
  accountName: z.string().trim().max(120).default(''),
  bankName: z.string().trim().max(120).default(''),
  branch: z.string().trim().max(120).default(''),
});
export type BankAccount = z.infer<typeof bankAccount>;

/**
 * Stored details are JSON. Details saved before the fields existed are one free-text line: it is used only when it is
 * plainly just an account number, because guessing which words are the number could send money to the wrong place.
 */
export function readBank(stored: string): BankAccount | null {
  try {
    const parsed = bankAccount.safeParse(JSON.parse(stored));
    if (parsed.success) return parsed.data;
  } catch {
    /* free text from before */
  }
  const text = stored.trim();
  return /^\d[\d -]{4,38}\d$/.test(text) ? { accountNumber: text, accountName: '', bankName: '', branch: '' } : null;
}

export const BANK_FIELDS = ['employee_code', 'employee_name', 'account_name', 'account_number', 'bank_name', 'branch', 'amount', 'currency',
  'period_name', 'period_from', 'period_to', 'run_number', 'reference', 'constant'] as const;
export type BankField = (typeof BANK_FIELDS)[number];
export const DELIMITERS = [',', ';', 'tab', '|'] as const;

export const bankTemplate = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,30}$/),
  name: z.string().trim().min(1).max(60),
  delimiter: z.enum(DELIMITERS),
  header: z.boolean(),
  bom: z.boolean(),
  columns: z.array(z.object({ header: z.string().trim().max(60), field: z.enum(BANK_FIELDS), value: z.string().max(100).optional() })).min(1).max(30),
}).refine((t) => ['account_number', 'amount'].every((f) => t.columns.some((c) => c.field === f)), { path: ['columns'], message: 'account_and_amount_required' });
export const bankTemplates = z.array(bankTemplate).min(1).max(10).refine((list) => new Set(list.map((t) => t.id)).size === list.length, { message: 'duplicate_id' });
export type BankTemplate = z.infer<typeof bankTemplate>;

export const DEFAULT_BANK_TEMPLATES: BankTemplate[] = [{
  id: 'standard', name: 'Standard', delimiter: ',', header: true, bom: true,
  columns: [
    { header: 'Account number', field: 'account_number' }, { header: 'Account name', field: 'account_name' },
    { header: 'Bank', field: 'bank_name' }, { header: 'Branch', field: 'branch' },
    { header: 'Amount', field: 'amount' }, { header: 'Reference', field: 'reference' },
  ],
}];
