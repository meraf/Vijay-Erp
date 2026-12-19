'use client';

import { AlertTriangle, Building2, HardDrive, Server } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { StatusPill } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useSaveState } from '../client/hooks';
import type { SaveState } from '../lib/save-state';
import { saveStateTone } from '../lib/status-view';

const icons: Record<SaveState, typeof Server> = { device: HardDrive, server: Server, head_office: Building2, attention: AlertTriangle };

/** The label for one state, for places that already know the state (lists, PDFs of the screen). */
export function SaveStateLabel({ state, className }: { state: SaveState; className?: string }) {
  const t = useTranslations('offline.saveState');
  const Icon = icons[state];
  return (
    <StatusPill tone={saveStateTone[state]} showDot={false} className={cn('gap-1.5', className)} data-save-state={state}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="whitespace-normal text-start leading-tight">{t(state)}</span>
    </StatusPill>
  );
}

export interface SaveStateBadgeProps {
  /** The id returned when the record was queued; null for a record that was loaded from the server. */
  recordId: string | null;
  /** When the server stored it (ms since epoch); null while unknown. */
  savedAt: number | null;
  className?: string;
}

/**
 * Where a record is saved: on this device, on the plant server, or at head office; or that it needs attention.
 * Never claims more than is known. Renders nothing until the device queue has been read.
 */
export function SaveStateBadge({ recordId, savedAt, className }: SaveStateBadgeProps) {
  const state = useSaveState(recordId, savedAt);
  if (!state) return null;
  return <span role="status"><SaveStateLabel state={state} className={className} /></span>;
}
