'use client';

import * as Popover from '@radix-ui/react-popover';
import { ChevronDown, Loader2, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';
import { useFieldProps } from './field-context';
import { controlBase, controlBorder } from './styles';

export interface ComboboxOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface ComboboxProps {
  value: string | null;
  onValueChange: (value: string | null, option: ComboboxOption | null) => void;
  /** Static options, filtered locally. */
  options?: readonly ComboboxOption[];
  /** Async source: called (debounced) with the typed query. Use instead of `options` for large lists. */
  loadOptions?: (query: string) => Promise<readonly ComboboxOption[]>;
  /** Label of the current value when it is not in the loaded options (async mode). */
  selectedLabel?: string;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  debounceMs?: number;
  className?: string;
  'aria-label'?: string;
}

const norm = (s: string) => s.toLocaleLowerCase().normalize('NFKD');

export function Combobox({
  value,
  onValueChange,
  options,
  loadOptions,
  selectedLabel,
  placeholder,
  clearable = true,
  disabled,
  invalid,
  required,
  id,
  name,
  debounceMs = 250,
  className,
  ...rest
}: ComboboxProps) {
  const t = useTranslations('ui.combobox');
  const f = useFieldProps({ id, invalid, required });
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const [remote, setRemote] = useState<readonly ComboboxOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const known = useRef(new Map<string, ComboboxOption>());

  const visible = useMemo<readonly ComboboxOption[]>(() => {
    if (loadOptions) return remote;
    const q = norm(query.trim());
    const all = options ?? [];
    return typing && q ? all.filter((o) => norm(`${o.label} ${o.description ?? ''}`).includes(q)) : all;
  }, [loadOptions, remote, options, query, typing]);

  for (const o of [...(options ?? []), ...remote]) known.current.set(o.value, o);
  const current = value ? (known.current.get(value) ?? null) : null;
  const currentLabel = current?.label ?? selectedLabel ?? '';

  useEffect(() => {
    if (!loadOptions || !open) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      loadOptions(typing ? query.trim() : '')
        .then((list) => {
          if (!cancelled) setRemote(list);
        })
        .catch(() => {
          if (!cancelled) setRemote([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, debounceMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [loadOptions, open, query, typing, debounceMs]);

  useEffect(() => setActive(0), [visible]);

  const close = useCallback(() => {
    setOpen(false);
    setTyping(false);
    setQuery('');
  }, []);

  const choose = (o: ComboboxOption) => {
    if (o.disabled) return;
    onValueChange(o.value, o);
    close();
    inputRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(i + 1, Math.max(visible.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      setActive(Math.max(visible.length - 1, 0));
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      const o = visible[active];
      if (o) choose(o);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      close();
    }
  };

  const activeId = open && visible[active] ? `${listId}-${active}` : undefined;

  return (
    <Popover.Root open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <Popover.Anchor asChild>
        <div className={cn('relative w-full', className)}>
          <input
            ref={inputRef}
            id={f.id}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-label={rest['aria-label']}
            aria-invalid={f['aria-invalid']}
            aria-required={f['aria-required']}
            aria-describedby={f['aria-describedby']}
            autoComplete="off"
            disabled={disabled}
            placeholder={placeholder}
            value={typing ? query : currentLabel}
            onFocus={() => !disabled && setOpen(true)}
            onClick={() => !disabled && setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setTyping(true);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            className={cn(controlBase, 'pe-20', controlBorder(f.invalid))}
          />
          <span className="absolute inset-y-0 end-2 flex items-center gap-1">
            {loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" /> : null}
            {clearable && value && !disabled ? (
              <button
                type="button"
                aria-label={t('clear')}
                className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                onClick={() => {
                  onValueChange(null, null);
                  setQuery('');
                  setTyping(false);
                  inputRef.current?.focus();
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              aria-label={t('toggle')}
              className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
              onClick={() => (open ? close() : (setOpen(true), inputRef.current?.focus()))}
            >
              <ChevronDown className="size-5" aria-hidden="true" />
            </button>
          </span>
          {name ? <input type="hidden" name={name} value={value ?? ''} /> : null}
        </div>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          sideOffset={4}
          align="start"
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (inputRef.current?.contains(e.target as Node)) e.preventDefault();
          }}
          className="z-50 max-h-72 w-[var(--radix-popper-anchor-width)] overflow-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-lg animate-pop-in"
        >
          <ul id={listId} role="listbox" className="flex flex-col">
            {visible.length === 0 ? (
              <li role="presentation" className="px-3 py-3 text-sm text-muted-foreground">
                {loading ? t('loading') : t('noResults')}
              </li>
            ) : (
              visible.map((o, i) => (
                <li
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={o.value === value}
                  aria-disabled={o.disabled || undefined}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                  className={cn(
                    'flex min-h-touch cursor-pointer flex-col justify-center rounded-sm px-3 py-1.5 text-base',
                    i === active && 'bg-primary-soft',
                    o.value === value && 'font-semibold',
                    o.disabled && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <span>{o.label}</span>
                  {o.description ? <span className="text-sm font-normal text-muted-foreground">{o.description}</span> : null}
                </li>
              ))
            )}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
