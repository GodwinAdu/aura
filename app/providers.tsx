'use client';

import { KernovaProvider } from '@kernova/framework/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import type { ReactNode } from 'react';

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <KernovaProvider>
        {children}
      </KernovaProvider>
    </QueryClientProvider>
  );
}
