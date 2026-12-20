import { certificateIssueRoute, certificatesListRoute } from '@/modules/quality/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = certificatesListRoute;
export const POST = certificateIssueRoute;
