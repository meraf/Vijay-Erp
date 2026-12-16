export const CAMERA_SLOTS = ['front', 'rear', 'middle', 'fourth'] as const;
export type CameraSlotKey = (typeof CAMERA_SLOTS)[number];
export type CameraPurpose = 'plate' | 'scale_display' | 'overall' | 'none';
export const DEFAULT_PURPOSE: Record<CameraSlotKey, CameraPurpose> = {
  front: 'plate', rear: 'plate', middle: 'overall', fourth: 'scale_display',
};
