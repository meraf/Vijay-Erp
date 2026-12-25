import { apiRoute } from '@/lib/api/route';
import { listProfiles, profilesInput, saveProfiles } from '@/modules/payroll/server/setup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'payroll.profiles' }, (c) => listProfiles(c.tx));
export const POST = apiRoute({ permission: 'payroll.profiles', withTx: true, body: profilesInput }, (c) => saveProfiles(c.tx, c.body, c));
