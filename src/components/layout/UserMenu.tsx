'use client';

import { KeyRound, LogOut, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, Popover, PopoverContent, PopoverTrigger, toast } from '@/components/ui';
import { Link } from '@/i18n/navigation';
import { useSessionUser } from '@/modules/auth/client';
import { useSignOut } from '@/modules/auth/client/use-sign-out';
import { useApiErrorText } from '@/modules/auth/components/use-api-error';

const item = 'flex min-h-touch w-full items-center gap-3 rounded-md px-3 text-start text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Name, roles, profile, change password and sign out (asks first when unsent work waits on this device). */
export function UserMenu() {
  const t = useTranslations('layout.user');
  const label = useTranslations('auth.signOut')('label');
  const roles = useTranslations('roles');
  const errorText = useApiErrorText();
  const user = useSessionUser();
  const { signOut, busy } = useSignOut();
  const [open, setOpen] = useState(false);
  if (!user) return null;

  const roleName = (key: string) => (roles.has(`${key}.name` as never) ? roles(`${key}.name` as never) : key);
  const initial = Array.from(user.fullName.trim())[0]?.toUpperCase() ?? '?';

  async function run() {
    try {
      const done = await signOut();
      if (done) setOpen(false);
    } catch (e) {
      const text = errorText(e);
      toast({ tone: 'danger', title: text.message, description: text.detail });
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" aria-label={t('menu', { name: user.fullName })} className="min-w-control gap-2 px-1 sm:px-2">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{initial}</span>
          <span className="hidden max-w-32 truncate text-sm font-medium md:inline">{user.fullName}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <div className="border-b border-border px-3 pb-2">
          <p className="break-words text-base font-semibold">{user.fullName}</p>
          <p className="break-all text-sm text-muted-foreground">{user.username}</p>
          <p className="mt-1 break-words text-sm">{user.roles.length === 0 ? t('noRoles') : user.roles.map(roleName).join(', ')}</p>
        </div>
        <ul className="flex flex-col pt-1">
          <li><Link href="/admin/profile" className={item} onClick={() => setOpen(false)}><UserRound aria-hidden="true" className="size-5" />{t('profile')}</Link></li>
          <li><Link href="/change-password" className={item} onClick={() => setOpen(false)}><KeyRound aria-hidden="true" className="size-5" />{t('changePassword')}</Link></li>
          <li>
            <button type="button" className={item} disabled={busy} onClick={run}>
              <LogOut aria-hidden="true" className="size-5" />
              {label}
            </button>
          </li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}
