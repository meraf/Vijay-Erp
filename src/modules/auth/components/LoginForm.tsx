'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, FormField, Input } from '@/components/ui';
import { useRouter } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { offlineRuntime } from '@/modules/offline/client';
import { loginSchema, type LoginInput } from '../lib/schemas';
import { FormAlert } from './FormAlert';
import { PasswordField } from './PasswordField';
import { useApiErrorText, type ErrorText } from './use-api-error';

export function LoginForm({ next }: { next?: string }) {
  const t = useTranslations('auth.login');
  const router = useRouter();
  const errorText = useApiErrorText();
  const [error, setError] = useState<ErrorText | null>(null);
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { username: '', password: '', next } });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const result = await apiFetch<{ redirectTo: string; user: { id: string } }>('/api/auth/login', { method: 'POST', body: { ...values, next } });
      await offlineRuntime().outbox.setUser(result.user.id).catch(() => undefined);
      router.replace(result.redirectTo);
      router.refresh();
    } catch (e) {
      setError(errorText(e));
      form.resetField('password');
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormField label={t('username')} error={errors.username?.message} required>
        <Input {...form.register('username')} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="text" autoFocus />
      </FormField>
      <FormField label={t('password')} error={errors.password?.message} required>
        <PasswordField {...form.register('password')} autoComplete="current-password" />
      </FormField>
      <FormAlert error={error} />
      <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
        {t('submit')}
      </Button>
      <p className="text-center text-sm text-muted-foreground">{t('forgot')}</p>
    </form>
  );
}
