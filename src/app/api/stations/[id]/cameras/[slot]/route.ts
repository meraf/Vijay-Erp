import { assignmentClear, assignmentSet } from '@/modules/cameras/server/routes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const PUT = assignmentSet;
export const DELETE = assignmentClear;
