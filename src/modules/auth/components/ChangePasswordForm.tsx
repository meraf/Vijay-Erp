'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, FormField, toast } from '@/components/ui';
import { useRouter } from '@/i18n/navigation';
import { apiFetch } from '@/lib/api/client';
import { changePasswordSchema } from '../lib/schemas';
import { FormAlert } from './FormAlert';
import { PasswordField } from './PasswordField';
import { useApiErrorText, type ErrorText } from './use-api-error';

const formSchema = changePasswordSchema
  .extend({ confirm: z.string().min(1, 'auth.validation.required') })
  .refine((v) => v.next === v.confirm, { path: ['confirm'], message: 'auth.validation.passwords_mismatch' });
type FormValues = z.infer<typeof formSchema>;

export function ChangePasswordForm({ minLength }: { minLength: number }) {
  const t = useTranslations('auth');
  const router = useRouter();
  const errorText = useApiErrorText();
  const [error, setError] = useState<ErrorText | null>(null);
  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: { current: '', next: '', confirm: '' } });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async ({ current, next }) => {
    setError(null);
    try {
      const result = await apiFetch<{ landing: string }>('/api/auth/change-password', { method: 'POST', body: { current, next }, mutationId: true });
      toast({ tone: 'success', title: t('changePassword.success') });
      router.replace(result.landing);
      router.refresh();
    } catch (e) {
      setError(errorText(e));
    }
  });

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormField label={t('changePassword.current')} error={errors.current?.message} required>
        <PasswordField {...form.register('current')} autoComplete="current-password" autoFocus />
      </FormField>
      <FormField label={t('changePassword.new')} hint={t('password.requirements', { min: minLength })} error={errors.next?.message} required>
        <PasswordField {...form.register('next')} autoComplete="new-password" />
      </FormField>
      <FormField label={t('changePassword.confirm')} error={errors.confirm?.message} required>
        <PasswordField {...form.register('confirm')} autoComplete="new-password" />
      </FormField>
      <FormAlert error={error} />
      <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
        {t('changePassword.submit')}
      </Button>
    </form>
  );
}
