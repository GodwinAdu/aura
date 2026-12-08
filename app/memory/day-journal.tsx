'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card } from '../components/ui';

interface DayEntry {
  id: string;
  time: string;
  kind: string;
  emoji: string;
  text: string;
}

/** "2026-12-08" moved by `days` */
function shift(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function label(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === shift(today, -1)) return 'Yesterday';
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/**
 * The day journal: what the user shared about each day (from chat and check-ins), with a way to
 * add a line themselves or remove one.
 */
export function DayJournal() {
  const [date, setDate] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['day', date],
    queryFn: async () => {
      const res = await fetch(`/api/day${date ? `?date=${date}` : ''}`);
      return res.json() as Promise<{ date: string; today: string; entries: DayEntry[] }>;
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['day'] });

  const add = useMutation({
    mutationFn: async (text: string) => {
      const res = await fetch('/api/day', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
      if (!res.ok) throw new Error('Could not save');
    },
    onSuccess: () => { setDraft(''); refresh(); },
  });
  const remove = useMutation({
    mutationFn: async (id: string) => { await fetch(`/api/day?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); },
    onSuccess: refresh,
  });

  const shown = data?.date ?? '';
  const today = data?.today ?? '';
  const isToday = shown !== '' && shown === today;

  return (
    <section className="animate-fade-in">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide flex items-center gap-2">
          <span>📓</span>
          <span>Your day{shown ? `: ${label(shown, today)}` : ''}</span>
        </h2>
        {shown && (
          <div className="flex items-center gap-1">
            <button onClick={() => setDate(shift(shown, -1))} className="px-2 py-1 rounded-lg text-xs text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50" aria-label="Previous day">‹</button>
            <button onClick={() => setDate(isToday ? shown : shift(shown, 1))} disabled={isToday} className="px-2 py-1 rounded-lg text-xs text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50 disabled:opacity-30" aria-label="Next day">›</button>
          </div>
        )}
      </div>
      <Card className="p-4">
        {isLoading ? (
          <p className="text-sm text-[var(--muted-foreground)]">Loading…</p>
        ) : (data?.entries.length ?? 0) === 0 ? (
          <p className="text-sm text-[var(--muted-foreground)]">
            {isToday ? "Nothing yet today. Tell Aura what you're up to, or answer one of its check-ins: it all lands here." : 'Nothing was shared this day.'}
          </p>
        ) : (
          <ul className="space-y-2">
            {data!.entries.map(e => (
              <li key={e.id} className="group flex items-start gap-3 text-sm">
                <span className="tabular-nums text-[11px] text-[var(--muted-foreground)] w-10 shrink-0 pt-0.5">{e.time}</span>
                <span className="shrink-0">{e.emoji}</span>
                <span className="flex-1 leading-relaxed break-words">{e.text}</span>
                <button
                  onClick={() => remove.mutate(e.id)}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 px-1.5 rounded text-xs text-red-400 hover:bg-red-500/10 transition-opacity"
                  aria-label="Remove"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
        {isToday && (
          <form
            onSubmit={e => { e.preventDefault(); if (draft.trim()) add.mutate(draft.trim()); }}
            className="mt-3 flex gap-2"
          >
            <input
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder="Add something about your day…"
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 px-3 py-2 text-sm outline-none focus:border-violet-500/50"
            />
            <button type="submit" disabled={!draft.trim() || add.isPending} className="px-3 py-2 rounded-xl text-xs font-medium bg-violet-600 text-white disabled:opacity-40">
              Add
            </button>
          </form>
        )}
      </Card>
    </section>
  );
}
