import { z } from 'zod';
import { CAMERA_SLOTS } from './slots';

export const slotSchema = z.enum(CAMERA_SLOTS);
export const stationSchema = z.object({ name: z.string().trim().min(1).max(80), kind: z.enum(['weighbridge', 'gate', 'other']).default('weighbridge') });
const unit = z.number().min(0).max(1);
export const roiSchema = z.object({ x: unit, y: unit, w: unit.positive(), h: unit.positive() })
  .refine((r) => r.x + r.w <= 1.0001 && r.y + r.h <= 1.0001, { message: 'roi_outside_frame' });
export const assignmentSchema = z.object({
  sourceType: z.enum(['usb', 'gateway', 'url']),
  fingerprint: z.string().min(1).max(1000),
  displayName: z.string().trim().min(1).max(120),
  url: z.string().url().max(500).refine((u) => { try { const p = new URL(u); return /^https?:$/.test(p.protocol) && !p.username && !p.password; } catch { return false; } }).optional(),
  purpose: z.enum(['plate', 'scale_display', 'overall', 'none']).optional(),
  roi: roiSchema.nullish(),
}).refine((a) => a.sourceType === 'usb' || !!a.url, { path: ['url'], message: 'url_required' });
export const beatSchema = z.object({ stationId: z.string().uuid(), slots: z.array(z.object({ slot: slotSchema, status: z.enum(['connected', 'connecting', 'reconnecting', 'lost']) })).max(4) });
export const eventSchema = z.object({ stationId: z.string().uuid(), slot: slotSchema.nullish(), event: z.enum(['detected', 'lost', 'restored']), fingerprint: z.string().min(1).max(1000) });
