import { serverEnv } from '@/config/env';
import { db } from '@/db/client';
import { apiRoute } from '@/lib/api/route';
import { PLATE_PRESETS } from '@/modules/ocr/lib/plate';
import { clientOcrConfig } from '@/modules/ocr/server/worker-proxy';
import { getSetting } from '@/modules/settings/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = apiRoute({ permission: 'ocr.read' }, async () => {
  const ids = (await getSetting<string>(db, 'ocr.plate_patterns')).split(',');
  return {
    ...clientOcrConfig(serverEnv()),
    patterns: ids.flatMap((id) => PLATE_PRESETS.filter((p) => p.id === id)),
    thresholds: { plate: await getSetting<number>(db, 'ocr.plate_confidence'), weight: await getSetting<number>(db, 'ocr.weight_confidence') },
    weightRange: { min: await getSetting<string>(db, 'ocr.weight_min'), max: await getSetting<string>(db, 'ocr.weight_max') },
    platesAgreeThreshold: await getSetting<number>(db, 'ocr.plates_agree_threshold'),
    requireOverrideReason: await getSetting<boolean>(db, 'ocr.require_override_reason'),
  };
});
