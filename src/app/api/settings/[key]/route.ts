import { settingKeyGetRoute, settingKeyPutRoute } from '@/modules/settings/server/key-routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = settingKeyGetRoute;
export const PUT = settingKeyPutRoute;
