/** Pure rules of the conflict list. Head office wins automatically; a person may then overrule it at head office. */
export type ConflictAction = 'keep_head_office' | 'send_to_head_office' | 'use_plant';
export type ServerRole = 'site' | 'cloud';

/** Sign-in, rights and signing keys are changed on head office's own screens, never copied from a plant conflict. */
const PROTECTED = ['users', 'roles', 'permissions', 'role_permissions', 'user_roles', 'signing_keys'];
const SECRET = /password|secret|token|private|encrypted|hash|pin_/i;
const NOISE = new Set(['updated_at']);

export function actionsFor(role: ServerRole, table: string): ConflictAction[] {
  if (PROTECTED.includes(table)) return ['keep_head_office'];
  return ['keep_head_office', role === 'site' ? 'send_to_head_office' : 'use_plant'];
}

type Row = Record<string, unknown> | null;
export interface FieldChange { field: string; plant: string; headOffice: string }

const show = (v: unknown) => {
  if (v === undefined || v === null) return '';
  const text = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
};

/** Only the fields that differ, without secrets. At the plant `local` is the plant's row; at head office it is head office's. */
export function differences(role: ServerRole, local: Row, remote: Row): FieldChange[] {
  const [plant, head] = role === 'site' ? [local, remote] : [remote, local];
  const fields = [...new Set([...Object.keys(plant ?? {}), ...Object.keys(head ?? {})])].sort();
  return fields
    .filter((f) => !NOISE.has(f) && !SECRET.test(f))
    .map((field) => ({ field, plant: show(plant?.[field]), headOffice: show(head?.[field]) }))
    .filter((c) => c.plant !== c.headOffice);
}
