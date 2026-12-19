import { z } from 'zod';
import { apiRoute } from '@/lib/api/route';
import { sql } from '@/modules/inventory/server/sql';
import { localeSchema } from '../lib/schemas';

/** PATCH /api/auth/locale: remembers the user's interface language (`users.locale`). Open to every signed-in user. */
export const localeRoute = apiRoute(
  { body: z.object({ locale: localeSchema }), allowPasswordChange: true, withTx: true },
  async ({ body, user, tx }) => {
    await tx.execute(sql`UPDATE users SET locale = ${body.locale} WHERE id = ${user.id}::uuid`);
    return { locale: body.locale };
  },
);
