import { alertRuleSaveRoute, alertRulesListRoute } from '@/modules/inventory/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = alertRulesListRoute;
export const PUT = alertRuleSaveRoute;
