export const SETUP_STEP_IDS = ['company', 'localization', 'units', 'items', 'parties', 'numbering', 'print'] as const;
export type SetupStepId = (typeof SETUP_STEP_IDS)[number];

/** Steps that cannot be proven from data alone (seeded defaults exist): an admin may confirm them. */
export const CONFIRMABLE: readonly SetupStepId[] = ['localization', 'units', 'numbering', 'print'];
export const isConfirmable = (id: string): id is SetupStepId => (CONFIRMABLE as readonly string[]).includes(id);

/** Facts read from the database, nothing else. */
export interface SetupFacts {
  companyNamed: boolean;
  localizationSaved: boolean;
  printSaved: boolean;
  baseUnits: number; // base units present (kg, pcs, m) of 3
  customUnits: number;
  items: { total: number; byType: Record<string, number> };
  parties: { total: number; suppliers: number; customers: number };
  numberFormatsChanged: number;
  confirmed: readonly string[];
}

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
  /** How it became done: from data, or confirmed by a person. */
  by: 'data' | 'confirmed' | null;
  href: string;
  /** Numbers for the translated detail line. */
  detail: Record<string, number>;
  confirmable: boolean;
}

export interface SetupStatus { steps: SetupStep[]; doneCount: number; total: number; complete: boolean; next: SetupStepId | null }

export const STEP_HREF: Record<SetupStepId, string> = {
  company: '/settings/company',
  localization: '/settings?group=localization',
  units: '/masterdata/units',
  items: '/masterdata/items',
  parties: '/masterdata/parties',
  numbering: '/settings/numbering',
  print: '/settings?group=print',
};

/** Pure: which steps are ticked, from real facts. Items need a raw material and a finished product. */
export function computeSetup(f: SetupFacts): SetupStatus {
  const confirmed = new Set(f.confirmed);
  const raw = f.items.byType.raw_material ?? 0;
  const finished = f.items.byType.finished_product ?? 0;
  const make = (id: SetupStepId, byData: boolean, detail: Record<string, number> = {}): SetupStep => {
    const byConfirm = !byData && confirmed.has(id) && isConfirmable(id);
    return { id, done: byData || byConfirm, by: byData ? 'data' : byConfirm ? 'confirmed' : null, href: STEP_HREF[id], detail, confirmable: isConfirmable(id) };
  };
  const steps: SetupStep[] = [
    make('company', f.companyNamed),
    make('localization', f.localizationSaved),
    make('units', f.customUnits > 0 && f.baseUnits === 3, { custom: f.customUnits, base: f.baseUnits }),
    make('items', f.items.total > 0 && raw > 0 && finished > 0, { total: f.items.total, raw, finished }),
    make('parties', f.parties.total > 0, { total: f.parties.total, suppliers: f.parties.suppliers, customers: f.parties.customers }),
    make('numbering', f.numberFormatsChanged > 0, { changed: f.numberFormatsChanged }),
    make('print', f.printSaved),
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done)?.id ?? null;
  return { steps, doneCount, total: steps.length, complete: doneCount === steps.length, next };
}

/** The dashboard banner is for the people who set the plant up. */
export const showsSetupBanner = (roles: readonly string[], status: Pick<SetupStatus, 'complete'>): boolean =>
  !status.complete && (roles.includes('admin') || roles.includes('manager'));
