'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { IconButton, Input } from '@/components/ui';

/** Password input with a show/hide button (44 px target). Use inside a FormField. */
export const PasswordField = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>>(function PasswordField(props, ref) {
  const t = useTranslations('auth.password');
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input ref={ref} {...props} type={shown ? 'text' : 'password'} className="pe-14" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <IconButton
        label={shown ? t('hide') : t('show')}
        icon={shown ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        size="sm"
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
        className="absolute end-1 top-1/2 -translate-y-1/2"
      />
    </div>
  );
});
