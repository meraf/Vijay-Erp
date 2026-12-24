import { z } from 'zod';

const money = z.string().regex(/^\d{1,12}(\.\d{1,3})?$/).refine((v) => Number(v) > 0);

export const advanceInput = z.object({
  employeeId: z.string().uuid(),
  amount: money,
  perPeriod: money,
  issuedOn: z.string().date(),
});
export type AdvanceInput = z.infer<typeof advanceInput>;
