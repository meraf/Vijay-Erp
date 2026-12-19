import { z } from 'zod';

/** Translatable text: one optional string per UI language. */
export const namesSchema = z.object({
  en: z.string().trim().max(200).optional(),
  hi: z.string().trim().max(200).optional(),
  am: z.string().trim().max(200).optional(),
  om: z.string().trim().max(200).optional(),
});
export type SettingNames = z.infer<typeof namesSchema>;

/** A name needs at least the English text so every language has something to fall back to. */
export const requiredNamesSchema = namesSchema.refine((n) => Boolean(n.en && n.en.length > 0), { message: 'english_required' });

export const LOCALES = ['en', 'hi', 'am', 'om'] as const;
export const PAPER_SIZES = ['A4', 'Letter'] as const;

/** True when the runtime knows this IANA time zone. */
export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const localizationSchemas = {
  defaultLocale: z.enum(LOCALES),
  timeZone: z.string().trim().min(1).max(64).refine(isTimeZone, { message: 'time_zone_unknown' }),
  currencyCode: z.string().trim().regex(/^[A-Z]{3}$/),
  currencySymbol: z.string().trim().min(1).max(5),
};

export const printSchemas = {
  paper: z.enum(PAPER_SIZES),
  marginMm: z.number().min(5).max(30),
  defaultCopies: z.union([z.literal(1), z.literal(2)]),
  copyLabel: requiredNamesSchema,
  headerText: namesSchema,
  footerText: namesSchema,
  showLogo: z.boolean(),
};

export const LOCALIZATION_KEYS = {
  defaultLocale: 'localization.default_locale',
  timeZone: 'localization.time_zone',
  currencyCode: 'localization.currency_code',
  currencySymbol: 'localization.currency_symbol',
} as const;

export const PRINT_KEYS = {
  paper: 'print.paper',
  marginMm: 'print.margin_mm',
  defaultCopies: 'print.default_copies',
  copyLabelFirst: 'print.copy_label_first',
  copyLabelSecond: 'print.copy_label_second',
  headerText: 'print.header_text',
  footerText: 'print.footer_text',
  showLogo: 'print.show_logo',
} as const;

export const DEFAULT_LOCALIZATION = {
  defaultLocale: 'en' as const,
  timeZone: 'Africa/Addis_Ababa',
  currencyCode: 'ETB',
  currencySymbol: 'Br',
};

export const DEFAULT_COPY_LABEL_FIRST: SettingNames = { en: 'Driver copy', hi: 'ड्राइवर प्रति', am: 'የአሽከርካሪ ቅጂ', om: 'Garagalcha konkolaachisaa' };
export const DEFAULT_COPY_LABEL_SECOND: SettingNames = { en: 'Office copy', hi: 'कार्यालय प्रति', am: 'የቢሮ ቅጂ', om: 'Garagalcha waajjiraa' };

export const DEFAULT_PRINT = {
  paper: 'A4' as const,
  marginMm: 12,
  defaultCopies: 2 as const,
  showLogo: true,
};
