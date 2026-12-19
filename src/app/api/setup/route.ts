import { setupStatusRoute } from '@/modules/setup/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = setupStatusRoute;
