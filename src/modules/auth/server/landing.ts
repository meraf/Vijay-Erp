import { navEntries } from '@/generated/nav.gen';
import { resolveLanding, type LandingSubject } from '../lib/roles';

/** Where a user goes after sign-in: their role's landing page once that page exists, else the account page. */
export const landingPath = (subject: readonly string[] | LandingSubject) => resolveLanding(subject, navEntries.map((n) => n.href));
