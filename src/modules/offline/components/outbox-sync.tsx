'use client';

import { useOutboxSync } from '../client/hooks';

/** Starts delivery of the device queue. Mount once, inside the QueryClientProvider, in the signed-in layout. */
export function OutboxSync() {
  useOutboxSync();
  return null;
}
