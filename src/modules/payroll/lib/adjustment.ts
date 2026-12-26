import { z } from 'zod';

export const adjustmentInput = z.object({
  employeeId: z.uuid(),
  periodId: z.uuid(),
  componentKey: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  /** Signed: positive adds to the component, negative takes away. */
  amount: z.string().regex(/^-?\d{1,12}(\.\d{1,3})?$/).refine((v) => /[1-9]/.test(v)),
  reason: z.string().trim().min(3).max(300),
});
export type AdjustmentInput = z.infer<typeof adjustmentInput>;
