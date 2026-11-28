'use client';

import { KernovaProvider } from '@kernova/framework/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ThemeProvider } from './components/theme-provider';

/** Sends the browser to sign-in when a session ends (any of the app's API calls answers 401) */
function useSignInRedirect() {
  useEffect(() => {
    const original = window.fetch as typeof window.fetch & { auraSignIn?: boolean };
    if (original.auraSignIn) return;
    const wrapped = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await original(input, init);
      if (res.status === 401) {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const sameSite = url.startsWith('/') || url.startsWith(window.location.origin);
        if (sameSite && !url.includes('/api/session') && !window.location.pathname.startsWith('/login')) {
          window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        }
      }
      return res;
    }) as typeof window.fetch & { auraSignIn?: boolean };
    wrapped.auraSignIn = true;
    window.fetch = wrapped;
  }, []);
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  useSignInRedirect();

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <KernovaProvider>
          {children}
        </KernovaProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
