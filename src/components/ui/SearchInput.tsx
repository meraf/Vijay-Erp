'use client';

import { Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { controlBase, controlBorder } from './styles';

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string;
  onValueChange: (value: string) => void;
  /** Wait this long after typing stops before calling onValueChange. 0 = every keystroke. */
  debounceMs?: number;
  /** Accessible name; defaults to the translated "Search". */
  label?: string;
}

export function SearchInput({ value, onValueChange, debounceMs = 300, label, placeholder, className, ...props }: SearchInputProps) {
  const t = useTranslations('ui');
  const [text, setText] = useState(value);
  const emitted = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Follow outside changes (for example "clear filters") but not our own echoes.
  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const emit = (next: string, immediate: boolean) => {
    clearTimeout(timer.current);
    const send = () => {
      emitted.current = next;
      onValueChange(next);
    };
    if (immediate || debounceMs <= 0) send();
    else timer.current = setTimeout(send, debounceMs);
  };

  return (
    <div className={cn('relative w-full', className)} role="search">
      <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
      <input
        {...props}
        type="search"
        value={text}
        aria-label={label ?? t('search.label')}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          emit(e.target.value, false);
        }}
        onKeyDown={(e) => {
          props.onKeyDown?.(e);
          if (e.key === 'Enter') emit(text, true);
          if (e.key === 'Escape' && text) {
            e.preventDefault();
            setText('');
            emit('', true);
          }
        }}
        className={cn(controlBase, controlBorder(false), 'ps-10 pe-11 [&::-webkit-search-cancel-button]:hidden')}
      />
      {text ? (
        <button
          type="button"
          aria-label={t('search.clear')}
          className="absolute end-0.5 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            setText('');
            emit('', true);
          }}
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      ) : null}
    </div>
  );
}
