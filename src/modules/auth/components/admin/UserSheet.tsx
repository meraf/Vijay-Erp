'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, Checkbox, FormField, Input, Select, Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui';
import { useSessionUser } from '@/modules/auth/client';
import { emailSchema, fullNameSchema } from '../../lib/admin-schemas';
import type { RoleRow, UserRow } from '../../lib/admin-types';
import { localeSchema, usernameSchema } from '../../lib/schemas';
import { useRoleLabel } from './use-admin';

const formSchema = z.object({ username: usernameSchema, fullName: fullNameSchema, email: emailSchema, locale: localeSchema, roles: z.array(z.string()) });
export type UserFormValues = z.infer<typeof formSchema>;

const empty: UserFormValues = { username: '', fullName: '', email: '', locale: 'en', roles: [] };

/** Create (user is null) or edit one account. Roles are ticked here; the admin role is offered to administrators only. */
export function UserSheet({ open, onOpenChange, user, roles, onSubmit }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserRow | null;
  roles: readonly RoleRow[];
  onSubmit: (values: UserFormValues) => Promise<boolean>;
}) {
  const t = useTranslations('users.form');
  const c = useTranslations('common.actions');
  const lang = useTranslations('lang.names');
  const label = useRoleLabel();
  const me = useSessionUser();
  const form = useForm<UserFormValues>({ resolver: zodResolver(formSchema), defaultValues: empty });
  const { errors, isSubmitting } = form.formState;

  useEffect(() => {
    if (open) form.reset(user ? { username: user.username, fullName: user.fullName, email: user.email ?? '', locale: user.locale, roles: user.roles } : empty);
  }, [open, user, form]);

  const submit = form.handleSubmit(async (values) => {
    if (await onSubmit(values)) onOpenChange(false);
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <SheetHeader>
            <SheetTitle>{user ? t('editTitle') : t('createTitle')}</SheetTitle>
            <SheetDescription>{user ? t('editDescription') : t('createDescription')}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col gap-4">
            <FormField label={t('username')} hint={user ? undefined : t('usernameHint')} error={errors.username?.message} required>
              <Input {...form.register('username')} disabled={user !== null} autoComplete="off" autoCapitalize="none" spellCheck={false} />
            </FormField>
            <FormField label={t('fullName')} error={errors.fullName?.message} required>
              <Input {...form.register('fullName')} autoComplete="off" />
            </FormField>
            <FormField label={t('email')} error={errors.email?.message} showOptional>
              <Input {...form.register('email')} type="email" inputMode="email" autoComplete="off" autoCapitalize="none" />
            </FormField>
            <FormField label={t('language')} error={errors.locale?.message}>
              <Controller
                control={form.control}
                name="locale"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange} options={(['en', 'hi', 'am', 'om'] as const).map((l) => ({ value: l, label: lang(l) }))} />
                )}
              />
            </FormField>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-base font-semibold">{t('roles')}</legend>
              <p className="mb-1 text-sm text-muted-foreground">{t('rolesHint')}</p>
              <Controller
                control={form.control}
                name="roles"
                render={({ field }) => (
                  <ul className="flex flex-col divide-y divide-border rounded-md border border-border px-3">
                    {roles.map((role) => (
                      <li key={role.key}>
                        <Checkbox
                          label={label(role)}
                          description={role.isSystem ? undefined : t('customRole')}
                          checked={field.value.includes(role.key)}
                          disabled={role.key === 'admin' && !me?.isAdmin}
                          onCheckedChange={(on) => field.onChange(on ? [...field.value, role.key] : field.value.filter((k) => k !== role.key))}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              />
            </fieldset>
          </SheetBody>
          <SheetFooter>
            <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>{c('cancel')}</Button>
            <Button type="submit" size="lg" loading={isSubmitting}>{user ? c('saveChanges') : c('create')}</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
