import type { NavItem } from '@/lib/registry-types';

export interface StartStep {
  id: string;
  href: string;
  /** Full message key of the step title. */
  titleKey: string;
  /** Full message key of the step description, when the step has one. */
  descriptionKey?: string;
}

/**
 * The "Getting started" checklist: the account page first, then every screen the user may open (the nav the shell
 * already filtered by permission), the role's own landing page before the rest. The dashboard itself is left out.
 */
export function gettingStarted(visible: readonly NavItem[], landing: string): StartStep[] {
  const screens = visible.filter((item) => item.href !== '/dashboard');
  const first = screens.filter((item) => item.href === landing);
  const rest = screens.filter((item) => item.href !== landing);
  return [
    { id: 'account', href: '/account', titleKey: 'dashboard.start.account.title', descriptionKey: 'dashboard.start.account.description' },
    ...[...first, ...rest].map((item) => ({ id: item.id, href: item.href, titleKey: item.labelKey })),
  ];
}

/** Widget grid span by size: sm is one column, md two, lg the full row. */
export const WIDGET_SPAN = { sm: '', md: 'md:col-span-2', lg: 'md:col-span-2 xl:col-span-4' } as const;
