import type { z } from 'zod';
import { QualityError, type Actor } from '../lib/types';

export const iso = (d: Date) => d.toISOString();
export const clean = (v: string | null | undefined) => (v?.trim() ? v.trim() : null);

/** Parses input with a shared schema; the failing field paths travel in the error params. */
export function parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new QualityError('invalid_input', { issues: result.error.issues.map((i) => i.path.join('.') || i.message) });
  return result.data;
}

/** The service checks the permission itself; routes check it too, this keeps the rule next to the action. */
export function requirePermission(actor: Actor, permission: string): void {
  if (actor.can?.(permission) !== true) throw new QualityError('permission_denied', { permission }, 403);
}

export const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
