'use client';

import { KernovaProvider } from '@kernova/framework/react';
import type { ReactNode } from 'react';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <KernovaProvider>
      {children}
    </KernovaProvider>
  );
}
