import { settingsGetRoute, settingsSaveRoute } from '@/modules/settings/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = settingsGetRoute;
export const PUT = settingsSaveRoute;
