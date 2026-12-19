'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, FormField, Input, PageHeader, Select, Skeleton, EmptyState, toast } from '@/components/ui';
import { usePathname, useRouter } from '@/i18n/navigation';
import { ApiError } from '@/lib/api/client';
import { useRefreshSession } from '@/modules/auth/client';
import { emailSchema, fullNameSchema } from '../../lib/admin-schemas';
import { localeSchema } from '../../lib/schemas';
import { FormAlert } from '../FormAlert';
import { PasswordField } from '../PasswordField';
import { useApiErrorText, type ErrorText } from '../use-api-error';
import { adminKeys, changeMyPassword, fetchMe, saveProfile } from './admin-client';
import { useRoleLabel } from './use-admin';

const detailsSchema = z.object({ fullName: fullNameSchema, email: emailSchema, locale: localeSchema });
type DetailsValues = z.infer<typeof detailsSchema>;
const passwordSchema = z
  .object({ current: z.string().min(1, 'auth.validation.required').max(200), next: z.string().min(1, 'auth.validation.required').max(200), confirm: z.string().min(1, 'auth.validation.required') })
  .refine((v) => v.next === v.confirm, { path: ['confirm'], message: 'auth.validation.passwords_mismatch' });
type PasswordValues = z.infer<typeof passwordSchema>;

export function ProfileScreen({ minLength }: { minLength: number }) {
  const t = useTranslations('users.profile');
  const lang = useTranslations('lang.names');
  const label = useRoleLabel();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const client = useQueryClient();
  const refreshSession = useRefreshSession();
  const errorText = useApiErrorText();
  const me = useQuery({ queryKey: adminKeys.me, queryFn: fetchMe });
  const [detailsError, setDetailsError] = useState<ErrorText | null>(null);
  const [passwordError, setPasswordError] = useState<ErrorText | null>(null);

  const details = useForm<DetailsValues>({ resolver: zodResolver(detailsSchema), defaultValues: { fullName: '', email: '', locale: locale as DetailsValues['locale'] } });
  const password = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { current: '', next: '', confirm: '' } });
  const profile = me.data?.profile;

  useEffect(() => {
    if (profile) details.reset({ fullName: profile.fullName, email: profile.email ?? '', locale: profile.locale });
  }, [profile, details]);

  const submitDetails = details.handleSubmit(async (values) => {
    setDetailsError(null);
    try {
      const result = await saveProfile(values);
      client.setQueryData(adminKeys.me, result);
      await refreshSession();
      toast({ tone: 'success', title: t('saved') });
      if (values.locale !== locale) router.replace(pathname, { locale: values.locale });
      else router.refresh();
    } catch (error) {
      setDetailsError(errorText(error));
    }
  });

  const submitPassword = password.handleSubmit(async ({ current, next }) => {
    setPasswordError(null);
    try {
      await changeMyPassword({ current, next });
      password.reset();
      toast({ tone: 'success', title: t('passwordChanged') });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'current_password_wrong') password.setError('current', { message: 'users.profile.currentWrong' });
      else setPasswordError(errorText(error));
    }
  });

  if (me.isLoading) return <div className="flex flex-col gap-4" aria-busy="true"><Skeleton className="h-10 w-64" /><Skeleton className="h-72" /><Skeleton className="h-72" /></div>;
  if (me.isError || !profile) return <EmptyState title={t('loadError')} action={<Button variant="outline" onClick={() => void me.refetch()}>{t('retry')}</Button>} />;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('title')} description={t('description')} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('details.title')}</CardTitle>
            <CardDescription>{t('details.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitDetails} noValidate className="flex flex-col gap-4">
              <FormField label={t('username')} hint={t('usernameHint')}>
                <Input value={profile.username} disabled readOnly />
              </FormField>
              <FormField label={t('fullName')} error={details.formState.errors.fullName?.message} required>
                <Input {...details.register('fullName')} autoComplete="name" />
              </FormField>
              <FormField label={t('email')} error={details.formState.errors.email?.message} showOptional>
                <Input {...details.register('email')} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" />
              </FormField>
              <FormField label={t('language')} hint={t('languageHint')} error={details.formState.errors.locale?.message}>
                <Controller
                  control={details.control}
                  name="locale"
                  render={({ field }) => <Select value={field.value} onValueChange={field.onChange} options={(['en', 'hi', 'am', 'om'] as const).map((l) => ({ value: l, label: lang(l) }))} />}
                />
              </FormField>
              <div>
                <p className="mb-1 text-base font-semibold">{t('roles')}</p>
                {profile.roleNames.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('noRoles')}</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">{profile.roleNames.map((r) => <li key={r.key}><Badge>{label(r)}</Badge></li>)}</ul>
                )}
              </div>
              <FormAlert error={detailsError} />
              <Button type="submit" size="lg" className="self-start" loading={details.formState.isSubmitting}>{t('save')}</Button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t('password.title')}</CardTitle>
            <CardDescription>{t('password.description')}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitPassword} noValidate className="flex flex-col gap-4">
              <FormField label={t('password.current')} error={password.formState.errors.current?.message} required>
                <PasswordField {...password.register('current')} autoComplete="current-password" />
              </FormField>
              <FormField label={t('password.new')} hint={t('password.requirements', { min: minLength })} error={password.formState.errors.next?.message} required>
                <PasswordField {...password.register('next')} autoComplete="new-password" />
              </FormField>
              <FormField label={t('password.confirm')} error={password.formState.errors.confirm?.message} required>
                <PasswordField {...password.register('confirm')} autoComplete="new-password" />
              </FormField>
              <p className="text-sm text-muted-foreground">{t('password.otherSessions')}</p>
              <FormAlert error={passwordError} />
              <Button type="submit" size="lg" className="self-start" loading={password.formState.isSubmitting}>{t('password.submit')}</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
