'use client';

import { useTranslations } from 'next-intl';
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, Kbd, Switch } from '@/components/ui';
import { useSessionUser } from '@/modules/auth/client';
import { clientCan } from '@/modules/auth/lib/client-user';
import { SHORTCUTS } from '../lib/shortcuts';

export function ShortcutsDialog({ open, onOpenChange, enabled, onEnabledChange }: { open: boolean; onOpenChange: (open: boolean) => void; enabled: boolean; onEnabledChange: (on: boolean) => void }) {
  const t = useTranslations('help');
  const user = useSessionUser();
  const rows = SHORTCUTS.filter((s) => !('permission' in s) || clientCan(user, s.permission));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader><DialogTitle>{t('shortcuts.title')}</DialogTitle></DialogHeader>
        <DialogBody>
          <dl className="divide-y divide-border">
            {rows.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 py-2">
                <dt className="min-w-0 break-words">{t(`shortcuts.${s.id}`)}</dt>
                <dd className="flex shrink-0 gap-1">{s.keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</dd>
              </div>
            ))}
          </dl>
          <Switch className="mt-3 border-t border-border pt-3" label={t('shortcuts.singleKeys')} description={t('shortcuts.singleKeysHint')} checked={enabled} onCheckedChange={onEnabledChange} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
