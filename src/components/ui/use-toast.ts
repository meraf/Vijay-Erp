'use client';

import { useSyncExternalStore } from 'react';

export type ToastTone = 'default' | 'success' | 'warning' | 'danger' | 'info';

export interface ToastInput {
  /** Already translated. */
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Milliseconds before it closes itself. Default 5000 (8000 for danger). Use Infinity to keep it until dismissed. */
  duration?: number;
  action?: { label: string; onClick: () => void };
}

export interface ToastItem extends ToastInput {
  id: string;
}

const MAX_TOASTS = 4;
let items: readonly ToastItem[] = [];
let counter = 0;
const listeners = new Set<() => void>();
const empty: readonly ToastItem[] = [];

function emit() {
  for (const listener of listeners) listener();
}

/** Shows a toast from anywhere (event handlers, mutation callbacks). Needs a mounted <Toaster /> (Providers mounts one). */
export function toast(input: ToastInput): { id: string; dismiss: () => void } {
  counter += 1;
  const id = `toast-${counter}`;
  items = [...items, { ...input, id }].slice(-MAX_TOASTS);
  emit();
  return { id, dismiss: () => dismissToast(id) };
}

export function dismissToast(id: string) {
  if (!items.some((item) => item.id === id)) return;
  items = items.filter((item) => item.id !== id);
  emit();
}

export function dismissAllToasts() {
  if (items.length === 0) return;
  items = [];
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useToast() {
  const toasts = useSyncExternalStore(
    subscribe,
    () => items,
    () => empty,
  );
  return { toasts, toast, dismiss: dismissToast, dismissAll: dismissAllToasts };
}
