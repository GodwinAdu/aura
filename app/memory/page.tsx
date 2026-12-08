'use client';

import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { CATEGORIES, type CategoryId } from '@/lib/memory-categories';
import { ArrowLeftIcon, BrainIcon } from '../components/icons';
import { Card, Button, Badge, Modal, Skeleton, EmptyState } from '../components/ui';
import { DayJournal } from './day-journal';

interface Entry {
  id: string;
  content: string;
  tags?: string[];
  createdAt?: string;
  category: CategoryId;
}

export default function MemoryPage() {
  const [search, setSearch] = useState('');
  const [section, setSection] = useState<CategoryId | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['memories', search],
    queryFn: async () => {
      const res = await fetch(`/api/memories?${new URLSearchParams({ q: search })}`);
      return res.json() as Promise<{ entries: Entry[]; error?: string; cleanup?: { junk: number; duplicates: number } }>;
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['memories'] });

  const saveEdit = useMutation({
    mutationFn: async ({ id, text }: { id: string; text: string }) => {
      const res = await fetch(`/api/memories?id=${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not save');
    },
    onSuccess: () => { setEditing(null); refresh(); },
  });

  const cleanup = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/memories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cleanup' }),
      });
      if (!res.ok) throw new Error('Cleanup failed');
    },
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      await fetch(`/api/memories?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    onSuccess: () => { setDeleteTarget(null); refresh(); },
  });

  const entries = data?.entries ?? [];
  const counts = useMemo(() => {
    const c = new Map<CategoryId, number>();
    for (const e of entries) c.set(e.category, (c.get(e.category) ?? 0) + 1);
    return c;
  }, [entries]);
  const sections = CATEGORIES.filter(c => (counts.get(c.id) ?? 0) > 0 && (!section || c.id === section));

  return (
    <div className="h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      {/* Header */}
      <header className="shrink-0 glass border-b border-[var(--border)]/50 px-4 py-4 sticky top-0 z-10">
        <div className="flex items-center justify-between mb-4">
          <Link href="/chat" className="flex items-center gap-2 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">
            <ArrowLeftIcon size={16} />
            <span>Chat</span>
          </Link>
          <div className="flex items-center gap-2">
            <BrainIcon size={20} className="text-violet-400" />
            <h1 className="text-lg font-bold">Memory</h1>
          </div>
          <div className="w-16" /> {/* Spacer for alignment */}
        </div>

        {/* Search */}
        <div className="relative">
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search what Aura remembers…"
            className="
              w-full rounded-2xl border border-[var(--border)]
              bg-[var(--muted)]/30 px-4 py-3.5 pl-11
              text-sm outline-none
              placeholder:text-[var(--muted-foreground)]
              focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10
              focus:bg-[var(--background)]
              transition-all duration-200
            "
          />
          <svg className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" width="16" height="16" viewBox="0 0 16 16" fill="none">
            <circle cx="7" cy="7" r="5" stroke="currentColor" strokeWidth="1.75" />
            <path d="M11 11L14 14" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
        </div>

        {/* Category pills */}
        {entries.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-4">
            <button
              onClick={() => setSection(null)}
              className={`
                text-xs px-3 py-1.5 rounded-full font-medium
                transition-all duration-200
                ${!section
                  ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-500/25'
                  : 'bg-[var(--muted)]/50 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]'
                }
              `}
            >
              All {entries.length}
            </button>
            {CATEGORIES.filter(c => counts.get(c.id)).map(c => (
              <button
                key={c.id}
                onClick={() => setSection(section === c.id ? null : c.id)}
                className={`
                  text-xs px-3 py-1.5 rounded-full font-medium
                  transition-all duration-200
                  ${section === c.id
                    ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md shadow-violet-500/25'
                    : 'bg-[var(--muted)]/50 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]'
                  }
                `}
              >
                {c.icon} {c.label} {counts.get(c.id)}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
        <div className="max-w-2xl mx-auto space-y-5">
          {/* What they shared about their day (hidden while searching memories) */}
          {!search && <DayJournal />}

          {/* Cleanup banner */}
          {(data?.cleanup?.junk ?? 0) + (data?.cleanup?.duplicates ?? 0) > 0 && (
            <Card variant="gradient" className="p-4 animate-slide-down">
              <div className="flex items-start gap-3">
                <span className="text-lg">🧹</span>
                <div className="flex-1">
                  <p className="text-sm font-medium mb-1">Clean up available</p>
                  <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                    Found {data!.cleanup!.junk > 0 && <>{data!.cleanup!.junk} system entries</>}
                    {data!.cleanup!.junk > 0 && data!.cleanup!.duplicates > 0 && ' and '}
                    {data!.cleanup!.duplicates > 0 && <>{data!.cleanup!.duplicates} duplicates</>} that can be removed.
                  </p>
                </div>
                <Button onClick={() => cleanup.mutate()} loading={cleanup.isPending} size="sm">
                  Clean up
                </Button>
              </div>
            </Card>
          )}

          {/* Loading state */}
          {isLoading && (
            <div className="space-y-3">
              {[1, 2, 3, 4].map(i => (
                <Card key={i} className="p-4">
                  <Skeleton className="h-4 w-3/4 mb-2" />
                  <Skeleton className="h-3 w-1/3" />
                </Card>
              ))}
            </div>
          )}

          {/* Error state */}
          {!isLoading && data?.error && (
            <div className="text-center py-8">
              <p className="text-sm text-red-500">{data.error}</p>
            </div>
          )}

          {/* Empty state */}
          {!isLoading && !data?.error && entries.length === 0 && (
            <EmptyState
              icon="🧠"
              title={search ? 'Nothing matches' : 'Nothing yet'}
              description={search
                ? `Aura doesn't remember anything with "${search}".`
                : "Tell Aura about yourself in chat: your work, the people in your life, what you're working toward. It shows up here."}
            />
          )}

          {/* Memory entries */}
          {!isLoading && sections.map(c => (
            <section key={c.id} className="animate-fade-in">
              <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3 flex items-center gap-2">
                <span>{c.icon}</span>
                <span>{c.label}</span>
                <span className="text-[10px] font-normal">({counts.get(c.id)})</span>
              </h2>
              <div className="space-y-2">
                {entries.filter(e => e.category === c.id).map(entry => (
                  <Card key={entry.id} className="p-4" hover>
                    {editing?.id === entry.id ? (
                      <div className="space-y-3">
                        <textarea
                          value={editing.text}
                          onChange={e => setEditing({ id: entry.id, text: e.target.value })}
                          rows={Math.min(8, Math.max(2, editing.text.split('\n').length + 1))}
                          autoFocus
                          className="
                            w-full rounded-xl border border-[var(--border)]
                            bg-[var(--muted)]/30 p-3 text-sm leading-relaxed
                            outline-none focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10
                          "
                        />
                        {saveEdit.isError && (
                          <p className="text-xs text-red-500">{(saveEdit.error as Error).message}</p>
                        )}
                        <div className="flex gap-2">
                          <Button onClick={() => saveEdit.mutate(editing)} loading={saveEdit.isPending} disabled={!editing.text.trim()} size="sm">
                            Save
                          </Button>
                          <Button onClick={() => setEditing(null)} variant="secondary" size="sm">
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <p className="flex-1 text-sm leading-relaxed whitespace-pre-wrap break-words">
                          {entry.content.replace(/^\[RULE\]\s*/, '')}
                        </p>
                        <div className="flex shrink-0 gap-1">
                          <button
                            onClick={() => setEditing({ id: entry.id, text: entry.content })}
                            className="px-2 py-1 rounded-lg text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50 transition-colors"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => setDeleteTarget(entry.id)}
                            className="px-2 py-1 rounded-lg text-xs text-red-400 hover:bg-red-500/10 transition-colors"
                          >
                            Forget
                          </button>
                        </div>
                      </div>
                    )}
                    {entry.createdAt && editing?.id !== entry.id && (
                      <p className="text-[10px] text-[var(--muted-foreground)] mt-2">
                        {new Date(entry.createdAt).toLocaleDateString()}
                      </p>
                    )}
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* Delete confirmation modal */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Forget this memory?">
        <p className="text-sm text-[var(--muted-foreground)] mb-5">
          Aura won&apos;t remember this anymore. This can&apos;t be undone.
        </p>
        <div className="flex gap-3">
          <Button
            onClick={() => deleteTarget && remove.mutate(deleteTarget)}
            loading={remove.isPending}
            variant="danger"
            className="flex-1"
          >
            Forget
          </Button>
          <Button onClick={() => setDeleteTarget(null)} variant="secondary" className="flex-1">
            Cancel
          </Button>
        </div>
      </Modal>
    </div>
  );
}
