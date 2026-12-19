'use client';

import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, CopyButton, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui';

export interface Secret { kind: 'created' | 'reset'; username: string; fullName: string; password: string }

/** Shows a temporary password exactly once. Closing the dialog discards it; the server keeps only the hash. */
export function TemporaryPasswordDialog({ secret, onClose }: { secret: Secret | null; onClose: () => void }) {
  const t = useTranslations('users.secret');
  const c = useTranslations('common.actions');
  return (
    <Dialog open={secret !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent size="md" hideClose onInteractOutside={(e) => e.preventDefault()}>
        {secret ? (
          <>
            <DialogHeader>
              <DialogTitle>{secret.kind === 'created' ? t('titleCreated') : t('titleReset')}</DialogTitle>
              <DialogDescription>{t('intro', { name: secret.fullName })}</DialogDescription>
            </DialogHeader>
            <DialogBody className="flex flex-col gap-4">
              <dl className="grid gap-3">
                <div>
                  <dt className="text-sm text-muted-foreground">{t('username')}</dt>
                  <dd className="break-all text-lg font-semibold">{secret.username}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">{t('password')}</dt>
                  <dd className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 select-all break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-xl font-bold tracking-wide" data-testid="temporary-password">
                      {secret.password}
                    </code>
                    <CopyButton value={secret.password} variant="secondary" />
                  </dd>
                </div>
              </dl>
              <p role="note" className="flex items-start gap-2 rounded-md border border-warning bg-warning-soft px-3 py-2 text-sm font-medium">
                <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                <span>{t('onceWarning')}</span>
              </p>
              <p className="text-sm text-muted-foreground">{t('mustChange')}</p>
            </DialogBody>
            <DialogFooter>
              <Button size="lg" onClick={onClose}>{c('close')}</Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
