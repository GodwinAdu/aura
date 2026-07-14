'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

export default function MemoryPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['all-memories'],
    queryFn: async () => {
      const res = await fetch('/api/memories?limit=50');
      return res.ok ? res.json() : { entries: [] };
    },
  });

  const entries = data?.entries || [];

  return (
    <div className="h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <header className="shrink-0 border-b border-[var(--border)] px-4 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Memory 🧠</h1>
          <p className="text-[11px] text-[var(--muted-foreground)]">Everything Aura remembers about you</p>
        </div>
        <Link href="/chat" className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-3 py-1.5 rounded-lg border border-[var(--border)]">
          ← Chat
        </Link>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-2xl mx-auto space-y-3">
          {isLoading && (
            <div className="flex justify-center py-12">
              <div className="h-5 w-5 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {!isLoading && entries.length === 0 && (
            <div className="text-center py-12">
              <p className="text-3xl mb-3">🧠</p>
              <p className="font-medium">No memories yet</p>
              <p className="text-sm text-[var(--muted-foreground)] mt-1">Tell Aura about yourself in chat and she&apos;ll remember it here.</p>
            </div>
          )}

          {entries.map((entry: any, i: number) => (
            <div key={i} className="border border-[var(--border)] rounded-lg p-3 hover:bg-[var(--muted)]/30 transition-colors">
              <p className="text-sm">{entry.content}</p>
              <div className="flex items-center gap-2 mt-2">
                {entry.tags?.length > 0 && entry.tags.slice(0, 3).map((tag: string) => (
                  <span key={tag} className="text-[9px] px-1.5 py-0.5 rounded-full bg-violet-500/10 text-violet-400">{tag}</span>
                ))}
                <span className="text-[10px] text-[var(--muted-foreground)] ml-auto">
                  {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : ''}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
