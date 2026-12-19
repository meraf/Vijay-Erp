'use client';

import { ErrorPanel } from '@/components/layout/ErrorPanel';

/** Error page for the public pages (sign-in, setup); the signed-in pages use the one inside (app). */
export default function LocaleError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl place-items-center px-4">
      <ErrorPanel {...props} />
    </main>
  );
}
