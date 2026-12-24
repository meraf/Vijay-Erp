import type { Layout } from './compose';

const QUALITY = ['quality-pass-rate', 'quality-held', 'quality-certificates'];
const PEOPLE = ['attendance-present', 'attendance-unverified'];

/** Default widget order by the user's first role; unlisted widgets follow in registry order. */
export function roleLayout(roles: readonly string[]): Layout {
  const peopleFirst = roles[0] === 'hr' || roles[0] === 'supervisor';
  return { order: peopleFirst ? [...PEOPLE, ...QUALITY] : [...QUALITY, ...PEOPLE], hidden: [] };
}
