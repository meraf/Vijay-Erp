import { z } from 'zod';
import { searchEntries } from '@/generated/search.gen';
import { apiRoute } from '@/lib/api/route';
import { searchAll } from '@/modules/dashboard/lib/search';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const query = z.object({ q: z.string().trim().max(80).default(''), locale: z.enum(['en', 'hi', 'am', 'om']).default('en') });

/** Signed-in users only. Each provider runs only if the user holds its permission. */
export const GET = apiRoute({ query }, async (c) => {
  if (c.query.q.length < 2) return { hits: [], failed: 0 };
  const ctx = {
    locale: c.query.locale,
    timeZone: process.env.DEFAULT_TIMEZONE || 'Africa/Addis_Ababa',
    userId: c.user.id,
    can: (permission: string) => c.actor.can?.(permission) ?? false,
  };
  const providers = searchEntries
    .filter((p) => ctx.can(p.permission))
    // The database already matched, possibly on a hidden column, so the query is kept as a keyword.
    .map((p) => async (q: string) => (await p.search(q, ctx)).map((h) => ({ ...h, group: p.labelKey, keywords: [h.subtitle ?? '', q] })));
  return searchAll(providers, c.query.q, new Set());
});
