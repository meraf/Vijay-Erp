import type { Locale } from './types';

export type RoleKey = 'admin' | 'manager' | 'supervisor' | 'store_keeper' | 'weighbridge_operator' | 'production' | 'quality_technician' | 'qc_manager' | 'hr' | 'auditor';

export interface SystemRole {
  key: RoleKey;
  names: Record<Locale, string>;
  description: string;
  /** Page shown right after sign-in. */
  landing: string;
}

/** Highest first: a user holding several roles lands where their most senior role does. */
export const SYSTEM_ROLES: readonly SystemRole[] = [
  { key: 'admin', landing: '/dashboard', description: 'Everything, including users, settings and backups',
    names: { en: 'Administrator', hi: 'प्रशासक', am: 'አስተዳዳሪ', om: 'Bulchaa' } },
  { key: 'manager', landing: '/dashboard', description: 'Oversight, approvals and reports',
    names: { en: 'Manager', hi: 'प्रबंधक', am: 'ሥራ አስኪያጅ', om: 'Hogganaa' } },
  { key: 'supervisor', landing: '/dashboard', description: 'Shift lead across gate, stores and production',
    names: { en: 'Supervisor', hi: 'पर्यवेक्षक', am: 'ተቆጣጣሪ', om: 'Hordoftuu' } },
  { key: 'store_keeper', landing: '/inventory/stock', description: 'Stores: receipts, dispatches and counts',
    names: { en: 'Store keeper', hi: 'भंडार प्रभारी', am: 'የመጋዘን ኃላፊ', om: 'Eegduu Mana Kuusaa' } },
  { key: 'weighbridge_operator', landing: '/weighbridge', description: 'Gate: weighing trucks and capturing evidence',
    names: { en: 'Weighbridge operator', hi: 'वेब्रिज ऑपरेटर', am: 'የድልድይ ሚዛን ኦፕሬተር', om: 'Oparetara Mizaana Konkolaataa' } },
  { key: 'production', landing: '/batches', description: 'Rolling mill: batches, issues and output',
    names: { en: 'Production', hi: 'उत्पादन', am: 'ምርት', om: 'Oomisha' } },
  { key: 'quality_technician', landing: '/quality/inspections', description: 'Lab: entering inspection results',
    names: { en: 'Quality technician', hi: 'गुणवत्ता तकनीशियन', am: 'የጥራት ቴክኒሽያን', om: 'Teekinishaanii Qulqullina' } },
  { key: 'qc_manager', landing: '/quality/approvals', description: 'Quality approvals and certificates',
    names: { en: 'QC manager', hi: 'गुणवत्ता नियंत्रण प्रबंधक', am: 'የጥራት ቁጥጥር ሥራ አስኪያጅ', om: "Hogganaa To'annoo Qulqullina" } },
  { key: 'hr', landing: '/attendance', description: 'People, attendance and payroll',
    names: { en: 'HR and payroll', hi: 'मानव संसाधन एवं वेतन', am: 'የሰው ኃይል እና ደመወዝ', om: 'Humna Namaa fi Kaffaltii' } },
  { key: 'auditor', landing: '/audit', description: 'Read-only access for audit',
    names: { en: 'Auditor', hi: 'लेखा परीक्षक', am: 'ኦዲተር', om: 'Odiitaraa' } },
];

export const ROLE_KEYS: readonly RoleKey[] = SYSTEM_ROLES.map((r) => r.key);
export const DEFAULT_LANDING = '/dashboard';

/** Where a user goes after sign-in: the landing page of their most senior role. */
export function landingFor(roles: readonly string[]): string {
  return SYSTEM_ROLES.find((r) => roles.includes(r.key))?.landing ?? DEFAULT_LANDING;
}

/** Permission keys a role holds, collected from every module's `roleGrants` (admin is implicit and never listed). */
export function grantsFor(role: string, grantEntries: Readonly<Record<string, readonly string[]>>): string[] {
  return [...new Set(grantEntries[role] ?? [])].sort();
}
