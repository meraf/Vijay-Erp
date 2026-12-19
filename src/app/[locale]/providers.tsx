'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ConfirmProvider, Toaster } from '@/components/ui';
import { PwaClient } from '@/modules/offline/components/pwa-client';

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <ConfirmProvider>
        {children}
        <Toaster />
        <PwaClient />
      </ConfirmProvider>
    </QueryClientProvider>
  );
}
