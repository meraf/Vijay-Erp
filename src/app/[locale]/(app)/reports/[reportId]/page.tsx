import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { pageAccess } from '@/modules/auth/server/guard';
import { can } from '@/modules/auth/lib/types';
import { ReportViewer } from '@/modules/reports/components/report-viewer';
import { findReport } from '@/modules/reports/server/run';

export const dynamic = 'force-dynamic';

/** Needs the report's own permission (inventory.view, batches.view ...); the API routes check it again. */
export default async function Page({ params }: { params: Promise<{ locale: string; reportId: string }> }) {
  const { locale, reportId } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const report = findReport(reportId);
  if (!report) notFound();
  const access = await pageAccess({ locale, path: `/reports/${reportId}`, permission: report.permission });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return <ReportViewer reportId={report.id} canPrint={can(access.user, 'print.use')} />;
}
