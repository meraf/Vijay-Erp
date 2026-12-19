import { z } from 'zod';

export const PRINT_LOCALES = ['en', 'hi', 'am', 'om'] as const;
export const printLocaleSchema = z.enum(PRINT_LOCALES);
export const printPaperSchema = z.enum(['A4', 'LETTER']);
export const printCopiesSchema = z.union([z.literal(1), z.literal(2)]);
export const PRINT_MODES = ['print', 'download', 'open'] as const;

/** Body of `POST /api/print/audit`: one record per print, download or open-in-new-tab. */
export const printAuditBody = z.object({
  entityType: z.string().trim().min(1).max(60).regex(/^[A-Za-z][A-Za-z0-9_.-]*$/),
  entityId: z.string().trim().min(1).max(100),
  copies: printCopiesSchema,
  locale: printLocaleSchema,
  mode: z.enum(PRINT_MODES).default('print'),
});
export type PrintAuditInput = z.infer<typeof printAuditBody>;

/** Query string every document endpoint can use: `?locale=hi&copies=2&paper=A4&disposition=attachment`. */
export const printQuerySchema = z.object({
  locale: printLocaleSchema.optional(),
  copies: z.enum(['1', '2']).transform((v) => (v === '2' ? 2 : 1) as 1 | 2).optional(),
  paper: printPaperSchema.optional(),
  disposition: z.enum(['inline', 'attachment']).optional(),
});
export type PrintQuery = z.infer<typeof printQuerySchema>;

export const PRINT_DIALOG_KEYS = { documentLocale: 'print.document_locale' } as const;
export const documentLocaleSettingSchema = z.enum(['ui', ...PRINT_LOCALES]);
