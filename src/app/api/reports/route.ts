import { reportsEntries } from '@/generated/reports.gen';
import { apiRoute } from '@/lib/api/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/reports: the reports this user may open (each report's own permission), for the reports index. */
export const GET = apiRoute({}, async (c) =>
  reportsEntries.filter((r) => c.actor.can(r.permission)).map((r) => ({ id: r.id, titleKey: r.titleKey, group: r.group })),
);
