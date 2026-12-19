import * as Icons from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Resolves a nav item's lucide icon name; unknown names fall back to a neutral dot icon. */
export function NavIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ((Icons as unknown as Record<string, LucideIcon | undefined>)[name] ?? Icons.Circle) as LucideIcon;
  return <Icon aria-hidden="true" className={className ?? 'size-5 shrink-0'} />;
}
