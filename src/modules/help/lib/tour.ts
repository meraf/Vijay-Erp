/** Roles that have their own tour card (`tour.roles.<key>`), most senior first. */
export const TOUR_ROLES = [
  'admin', 'manager', 'supervisor', 'store_keeper', 'weighbridge_operator', 'production', 'quality_technician', 'qc_manager', 'hr', 'auditor',
] as const;
export type TourRole = (typeof TOUR_ROLES)[number];

export const tourRoles = (roles: readonly string[]): TourRole[] => TOUR_ROLES.filter((r) => roles.includes(r));

/** Message bases of the cards, in order: the shared start, what each of the person's roles does, then the basics. */
export function tourSteps(roles: readonly string[]): string[] {
  // An administrator may hold other roles too; three role cards are enough for a first look.
  return ['steps.welcome', ...tourRoles(roles).slice(0, 3).map((r) => `roles.${r}`), 'steps.search', 'steps.saving', 'steps.alerts', 'steps.help'];
}

export const tourKey = (userId: string) => `rebar.tour.${userId}`;
export const TOUR_EVENT = 'rebar:tour';
