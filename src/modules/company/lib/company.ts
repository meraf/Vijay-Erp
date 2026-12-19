import { z } from 'zod';
import type { CompanyProfile, ImageData, Locale } from '@/modules/print/lib/types';
import type { Names } from '@/modules/masterdata/lib/names';

export const COMPANY_KEY = 'company.profile';
/** Images live inside the stored profile (base64), so they work on Vercel's read-only disk and travel with sync. */
export const MAX_IMAGE_BYTES = 400_000;
export const MAX_TAX_IDS = 10;
export const MAX_PHONES = 5;

const names = z.object({
  en: z.string().trim().max(300).optional(),
  hi: z.string().trim().max(300).optional(),
  am: z.string().trim().max(300).optional(),
  om: z.string().trim().max(300).optional(),
});
const requiredNames = names.refine((n) => Boolean(n.en && n.en.length > 0), { message: 'english_required' });

/** base64 length of MAX_IMAGE_BYTES, with a little slack for padding. */
const MAX_B64 = Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4;
export const imageSchema = z.object({
  mime: z.enum(['image/png', 'image/jpeg']),
  data: z.string().max(MAX_B64).regex(/^[A-Za-z0-9+/]+={0,2}$/),
}).nullable();
export type StoredImage = z.infer<typeof imageSchema>;

export const companySchema = z.object({
  legalName: requiredNames,
  tradeName: names,
  address: names,
  plantLocation: names,
  phones: z.array(z.string().trim().min(3).max(30)).max(MAX_PHONES),
  email: z.union([z.literal(''), z.string().trim().email().max(200)]),
  website: z.union([z.literal(''), z.string().trim().url().max(200)]),
  taxIds: z.array(z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(60) })).max(MAX_TAX_IDS),
  logoLight: imageSchema,
  logoPrint: imageSchema,
  stamp: imageSchema,
  signature: imageSchema,
  footerText: names,
});
export type CompanyData = z.infer<typeof companySchema>;

export const DEFAULT_COMPANY: CompanyData = {
  legalName: {}, tradeName: {}, address: {}, plantLocation: {}, phones: [], email: '', website: '', taxIds: [],
  logoLight: null, logoPrint: null, stamp: null, signature: null, footerText: {},
};

/** The stored value is always read through the schema; anything invalid or missing falls back field by field. */
export function readCompany(stored: unknown): CompanyData {
  const whole = companySchema.safeParse(stored);
  if (whole.success) return whole.data;
  const source = stored && typeof stored === 'object' ? (stored as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...DEFAULT_COMPANY };
  for (const key of Object.keys(DEFAULT_COMPANY) as (keyof CompanyData)[]) {
    const shape = (companySchema.shape as Record<string, z.ZodType>)[key]!;
    const field = shape.safeParse(source[key]);
    if (field.success) out[key] = field.data;
    else if (key === 'legalName') {
      const loose = names.safeParse(source[key]);
      out[key] = loose.success ? loose.data : {};
    }
  }
  return out as CompanyData;
}

export const hasContent = (n: Names | undefined): boolean => Object.values(n ?? {}).some((v) => typeof v === 'string' && v.trim() !== '');

/** Names with empty entries removed; keeps only English and the asked language when `locale` is given. */
export function pickNames(n: Names | undefined, locale?: Locale): Names | undefined {
  if (!hasContent(n)) return undefined;
  const out: Names = {};
  for (const l of ['en', 'hi', 'am', 'om'] as const) {
    const v = n?.[l]?.trim();
    if (v && (!locale || l === 'en' || l === locale)) out[l] = v;
  }
  return out;
}

export function decodeImage(image: StoredImage | undefined): ImageData | undefined {
  if (!image) return undefined;
  const bytes = Uint8Array.from(Buffer.from(image.data, 'base64'));
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return undefined;
  const png = bytes[0] === 0x89 && bytes[1] === 0x50;
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  if (image.mime === 'image/png' ? !png : !jpg) return undefined;
  return { data: bytes, format: png ? 'png' : 'jpg' };
}

/**
 * The profile the PDF header needs, or undefined while no legal name has been entered.
 * The print logo wins over the light-screen logo; `showLogo: false` (Settings -> Print) leaves the logo out.
 */
export function toCompanyProfile(data: CompanyData, options: { locale?: Locale; showLogo?: boolean } = {}): CompanyProfile | undefined {
  const legalName = pickNames(data.legalName, options.locale);
  if (!legalName) return undefined;
  const profile: CompanyProfile = { legalName };
  const trade = pickNames(data.tradeName, options.locale);
  if (trade) profile.tradeName = trade;
  const address = pickNames(data.address, options.locale);
  if (address) profile.address = address;
  if (data.taxIds.length > 0) profile.taxIds = data.taxIds.map(({ label, value }) => ({ label, value }));
  if (options.showLogo !== false) {
    const logo = decodeImage(data.logoPrint) ?? decodeImage(data.logoLight);
    if (logo) profile.logo = logo;
  }
  return profile;
}

/** Cleans a form value before validation: trims text, drops blank phones and half-filled tax IDs and blank translations. */
export function cleanCompany(input: CompanyData): CompanyData {
  const clean = (n: Names): Names => Object.fromEntries(Object.entries(n).map(([k, v]) => [k, (v ?? '').trim()]).filter(([, v]) => v !== '')) as Names;
  return {
    ...input,
    legalName: clean(input.legalName), tradeName: clean(input.tradeName), address: clean(input.address),
    plantLocation: clean(input.plantLocation), footerText: clean(input.footerText),
    phones: input.phones.map((p) => p.trim()).filter(Boolean),
    email: input.email.trim(), website: input.website.trim(),
    taxIds: input.taxIds.map((t) => ({ label: t.label.trim(), value: t.value.trim() })).filter((t) => t.label && t.value),
  };
}

export const sameCompany = (a: CompanyData, b: CompanyData): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Audit copies show that an image exists without storing the bytes again. */
export function auditView(data: CompanyData): Record<string, unknown> {
  const mark = (i: StoredImage) => (i ? { mime: i.mime, bytes: Math.floor((i.data.length * 3) / 4) } : null);
  return { ...data, logoLight: mark(data.logoLight), logoPrint: mark(data.logoPrint), stamp: mark(data.stamp), signature: mark(data.signature) };
}
