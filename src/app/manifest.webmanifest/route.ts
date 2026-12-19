import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { getCompanyProfile } from '@/modules/company/server';
import { localizedName } from '@/modules/masterdata/lib/names';
import { buildManifest, MANIFEST_LOCALES } from '@/modules/offline/lib/manifest';
import { LOCALE_COOKIE } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/** Manifest named after the company profile; falls back to the product name when there is no profile or no database. */
export async function GET() {
  const jar = await cookies();
  const raw = jar.get(LOCALE_COOKIE)?.value ?? 'en';
  const locale = (MANIFEST_LOCALES as readonly string[]).includes(raw) ? raw : 'en';
  let companyName: string | null = null;
  try {
    const profile = await getCompanyProfile(locale);
    if (profile) companyName = localizedName({ names: profile.tradeName ?? profile.legalName }, locale);
  } catch {
    companyName = null;
  }
  const productName = (await getTranslations({ locale, namespace: 'shell' }))('productName');
  return new Response(JSON.stringify(buildManifest({ companyName, locale, productName })), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
  });
}
