import { companyGetRoute, companySaveRoute } from '@/modules/company/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = companyGetRoute;
export const PUT = companySaveRoute;
