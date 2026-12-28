import type { ReactNode } from 'react';
import { db } from '@/db/client';
import { FullscreenButton } from '@/modules/weighbridge/components/FullscreenButton';
import { loadWeighbridgeSettings } from '@/modules/weighbridge/server';

export const dynamic = 'force-dynamic';

/** Shared by the gate screens. Each page still checks access itself. */
export default async function Layout({ children }: { children: ReactNode }) {
  const { autoFullscreen } = await loadWeighbridgeSettings(db);
  return (
    <>
      <FullscreenButton auto={autoFullscreen} />
      {children}
    </>
  );
}
