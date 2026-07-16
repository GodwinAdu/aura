'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';

export default function MemoryPage() {
  const [search, setSearch] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['all-memories', search, activeTag],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (search) params.set('q', search);
      if (activeTag) params.set('tag', activeTag);
      params.set('limit', '50');
      const res = await fetch(`/api/memories?${params.toString()}`);
      return res.ok ? res.json() : { entries: [] };
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/memories?id=${id}`, { method: 'DELETE' });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-memories'] });
      setDeleteTarget(null);
    },
  });

  const entries = data?.entries || [];

  // Collect all unique tags from entries
  const allTags: string[] = Array.from(new Set(entries.flatMap((e: any) => e.tags || []))) as string[];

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
        <div className="max-w-2xl mx-auto space-y-4">

          {/* Stats Banner */}
          <div className="border border-[var(--border)] rounded-xl p-4 flex items-center justify-between bg-violet-500/5">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-violet-500/10 flex items-center justify-center text-lg">🧠</div>
              <div>
                <p className="text-sm font-semibold">{entries.length} memories</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">{allTags.length} tags collected</p>
              </div>
            </div>
            {activeTag && (
              <button onClick={() => setActiveTag(null)} className="text-[10px] px-2 py-1 rounded-md border border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
                Clear filter
              </button>
            )}
          </div>

          {/* Search Bar */}
          <div className="relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search memories..."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-4 py-3 pl-10 text-sm outline-none placeholder:text-[var(--muted-foreground)] focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10"
            />
            <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" width="14" height="14" viewBox="0 0 16 16" fill="none">
              <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.5"/>
              <path d="M11 11L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>

          {/* Tag Filter Chips */}
          {allTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {allTags.map((tag: string) => (
                <button
                  key={tag}
                  onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                  className={`text-[10px] px-2.5 py-1 rounded-full transition-colors ${
                    activeTag === tag
                      ? 'bg-violet-500 text-white'
                      : 'bg-violet-500/10 text-violet-400 hover:bg-violet-500/20'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {/* Loading Skeleton */}
          {isLoading && (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="border border-[var(--border)] rounded-lg p-4 animate-pulse">
                  <div className="h-4 bg-[var(--muted)] rounded w-3/4 mb-3" />
                  <div className="h-3 bg-[var(--muted)] rounded w-1/2 mb-2" />
                  <div className="flex gap-2">
                    <div className="h-4 w-12 bg-[var(--muted)] rounded-full" />
                    <div className="h-4 w-16 bg-[var(--muted)] rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!isLoading && entries.length === 0 && (
            <div className="text-center py-16">
              <p className="text-4xl mb-4">🧠</p>
              <p className="font-semibold text-lg">No memories yet</p>
              <p className="text-sm text-[var(--muted-foreground)] mt-2 max-w-sm mx-auto">
                {search ? `No results for "${search}"` : 'Tell Aura about yourself in chat and she\'ll remember it here. Preferences, facts, contacts — everything you share becomes memory.'}
              </p>
              {search && (
                <button onClick={() => setSearch('')} className="mt-4 text-xs text-violet-400 hover:text-violet-300">
                  Clear search
                </button>
              )}
            </div>
          )}

          {/* Memory Cards */}
          {!isLoading && entries.length > 0 && (
            <div className="space-y-3">
              {entries.map((entry: any, i: number) => (
                <div key={entry.id || i} className="group relative border border-[var(--border)] rounded-lg p-4 hover:bg-[var(--muted)]/30 transition-colors">
                  <p className="text-sm leading-relaxed pr-8">{entry.content}</p>

                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    {entry.tags?.length > 0 && entry.tags.map((tag: string) => (
                      <button
                        key={tag}
                        onClick={() => setActiveTag(tag)}
                        className="text-[9px] px-1.5 py-0.5 rounded-full bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 transition-colors"
                      >
                        {tag}
                      </button>
                    ))}
                    {entry.score != null && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400">
                        {(entry.score * 100).toFixed(0)}% match
                      </span>
                    )}
                    <span className="text-[10px] text-[var(--muted-foreground)] ml-auto">
                      {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : ''}
                    </span>
                  </div>

                  {/* Delete Button (hover) */}
                  <button
                    onClick={() => setDeleteTarget(entry.id || `${i}`)}
                    className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity h-7 w-7 rounded-md flex items-center justify-center text-red-400 hover:bg-red-500/10"
                    title="Delete memory"
                  >
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                      <path d="M3 4H13M5.5 4V3C5.5 2.44772 5.94772 2 6.5 2H9.5C10.0523 2 10.5 2.44772 10.5 3V4M6.5 7V11.5M9.5 7V11.5M4.5 4L5 13C5 13.5523 5.44772 14 6 14H10C10.5523 14 11 13.5523 11 13L11.5 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="bg-[var(--background)] border border-[var(--border)] rounded-xl p-5 w-full max-w-sm shadow-xl">
            <p className="text-sm font-semibold">Delete this memory?</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1.5">This action cannot be undone. The memory will be permanently removed.</p>
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => deleteMutation.mutate(deleteTarget)}
                disabled={deleteMutation.isPending}
                className="flex-1 px-3 py-2 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-500 disabled:opacity-50"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
              </button>
              <button
                onClick={() => setDeleteTarget(null)}
                className="flex-1 px-3 py-2 text-xs font-medium border border-[var(--border)] rounded-lg hover:bg-[var(--muted)]/50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
