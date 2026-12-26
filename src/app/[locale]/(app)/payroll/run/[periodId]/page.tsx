import { hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ForbiddenPanel } from '@/components/layout/ForbiddenPanel';
import { routing } from '@/i18n/routing';
import { can } from '@/modules/auth/lib/types';
import { z } from 'zod';
import { pageAccess } from '@/modules/auth/server/guard';
import { RunScreen } from '@/modules/payroll/components/RunScreen';

export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ locale: string; periodId: string }> }) {
  const { locale, periodId } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  if (!z.uuid().safeParse(periodId).success) notFound();
  const path = `/payroll/run/${periodId}`;
  const access = await pageAccess({ locale, path, permission: 'payroll.view' });
  if (!access.ok) return <ForbiddenPanel user={access.user} />;
  return (
    <RunScreen
      periodId={periodId}
      userId={access.user.id}
      canRun={can(access.user, 'payroll.run')}
      canApprove={can(access.user, 'payroll.approve')}
      canLock={can(access.user, 'payroll.lock')}
      canProfiles={can(access.user, 'payroll.profiles')}
      canViewAttendance={can(access.user, 'attendance.view')}
      canApproveAttendance={can(access.user, 'attendance.approve')}
      canPayslips={can(access.user, 'payroll.payslips')}
      canExport={can(access.user, 'payroll.export')}
      canBank={can(access.user, 'payroll.bank_details')}
    />
  );
}
