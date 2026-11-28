'use client';

import { useEffect, useState } from 'react';

/** Where to go after signing in: a path on this site only */
function nextPath(): string {
  if (typeof window === 'undefined') return '/chat';
  const next = new URLSearchParams(window.location.search).get('next') || '/chat';
  return next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/chat';
}

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    fetch('/api/session')
      .then(r => r.json())
      .then(s => {
        if (s.signedIn) window.location.replace(nextPath());
        else setConfigured(Boolean(s.configured));
      })
      .catch(() => setConfigured(true));
  }, []);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        window.location.replace(nextPath());
        return;
      }
      const data = await res.json().catch(() => ({}));
      setError(data.error || 'Could not sign in.');
      setPassword('');
    } catch {
      setError('Cannot reach Aura. Is it running?');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-[100dvh] flex items-center justify-center bg-[var(--background)] text-[var(--foreground)] px-6">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center shadow-lg shadow-violet-500/20 mb-4">
            <svg width="20" height="20" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white" /></svg>
          </div>
          <h1 className="text-xl font-semibold">Welcome back</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">Aura keeps your email, calendar, and memories private. Sign in to continue.</p>
        </div>

        {configured === false ? (
          <div className="rounded-xl border border-[var(--border)] p-4 text-sm leading-relaxed">
            <p className="font-medium mb-1">Aura is locked</p>
            <p className="text-[var(--muted-foreground)]">
              Set a password first: add <code className="px-1 py-0.5 rounded bg-[var(--muted)]">AURA_PASSWORD=…</code> to
              <code className="px-1 py-0.5 rounded bg-[var(--muted)] ml-1">.env.local</code> and restart Aura.
            </p>
          </div>
        ) : (
          <form onSubmit={signIn} className="space-y-3">
            <label htmlFor="password" className="sr-only">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full px-4 py-3 rounded-xl border border-[var(--border)] bg-transparent text-sm outline-none focus:ring-2 focus:ring-violet-500/50"
            />
            {error && <p role="alert" className="text-sm text-[var(--destructive)]">{error}</p>}
            <button
              type="submit"
              disabled={busy || !password}
              className="w-full py-3 rounded-xl bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 disabled:opacity-50 transition-colors"
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
