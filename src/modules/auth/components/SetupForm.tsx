'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, FormField, Input } from '@/components/ui';
import { useRouter } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { setupSchema } from '../lib/schemas';
import { FormAlert } from './FormAlert';
import { PasswordField } from './PasswordField';
import { useApiErrorText, type ErrorText } from './use-api-error';

const formSchema = setupSchema
  .omit({ locale: true })
  .extend({ confirm: z.string().min(1, 'auth.validation.required') })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'auth.validation.passwords_mismatch' });
type FormValues = z.infer<typeof formSchema>;

export function SetupForm({ minLength, tokenRequired }: { minLength: number; tokenRequired: boolean }) {
  const t = useTranslations('auth');
  const locale = useLocale() as 'en' | 'hi' | 'am' | 'om';
  const router = useRouter();
  const errorText = useApiErrorText();
  const [error, setError] = useState<ErrorText | null>(null);
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { fullName: '', username: '', password: '', confirm: '', setupToken: '' } });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async ({ confirm: _confirm, setupToken, ...values }) => {
    setError(null);
    try {
      const result = await apiFetch<{ redirectTo: string }>('/api/auth/setup', { method: 'POST', body: { ...values, locale, setupToken: tokenRequired ? setupToken : undefined } });
      router.replace(result.redirectTo);
      router.refresh();
    } catch (e) {
      setError(errorText(e));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormField label={t('setup.fullName')} error={errors.fullName?.message} required>
        <Input {...form.register('fullName')} autoComplete="name" autoFocus />
      </FormField>
      <FormField label={t('setup.username')} hint={t('setup.usernameHint')} error={errors.username?.message} required>
        <Input {...form.register('username')} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </FormField>
      <FormField label={t('setup.password')} hint={t('password.requirements', { min: minLength })} error={errors.password?.message} required>
        <PasswordField {...form.register('password')} autoComplete="new-password" />
      </FormField>
      <FormField label={t('setup.confirm')} error={errors.confirm?.message} required>
        <PasswordField {...form.register('confirm')} autoComplete="new-password" />
      </FormField>
      {tokenRequired ? (
        <FormField label={t('setup.token')} hint={t('setup.tokenHint')} error={errors.setupToken?.message} required>
          <Input {...form.register('setupToken')} autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </FormField>
      ) : null}
      <FormAlert error={error} />
      <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
        {t('setup.submit')}
      </Button>
    </form>
  );
}
