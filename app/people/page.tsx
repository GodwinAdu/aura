'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftIcon, CheckIcon, TrashIcon } from '../components/icons';
import { Badge, Button, Card, EmptyState, Skeleton } from '../components/ui';

interface Person {
  id: string;
  name: string;
  relationship: string;
  lastTalkedAt: string | null;
  daysSince: number | null;
  cadenceDays: number;
  cadence: string;
  overdue: boolean;
  birthday: { inDays: number; date: string; turning?: number } | null;
  notes: string[];
}

const CADENCES: [number, string][] = [[0, 'No reminders'], [7, 'Every week'], [14, 'Every 2 weeks'], [30, 'Every month'], [90, 'Every 3 months']];

function since(days: number | null): string {
  if (days === null) return 'No catch-up noted yet';
  if (days === 0) return 'Caught up today';
  if (days === 1) return 'Caught up yesterday';
  if (days < 14) return `Caught up ${days} days ago`;
  if (days < 60) return `Caught up ${Math.round(days / 7)} weeks ago`;
  return `Caught up ${Math.round(days / 30)} months ago`;
}

function birthdayLine(b: NonNullable<Person['birthday']>): string | null {
  if (b.inDays > 30) return null;
  const turning = b.turning ? ` (turning ${b.turning})` : '';
  if (b.inDays === 0) return `🎂 Birthday today${turning}`;
  if (b.inDays === 1) return `🎂 Birthday tomorrow${turning}`;
  return `🎂 Birthday in ${b.inDays} days${turning}`;
}

function PersonCard({ person }: { person: Person }) {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await fetch('/api/people', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: person.id, ...body }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not save');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['people'] }),
  });
  const remove = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/people?id=${encodeURIComponent(person.id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not remove');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['people'] }),
  });
  const bday = person.birthday && birthdayLine(person.birthday);

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold">{person.name}</p>
            {person.relationship && <Badge>{person.relationship}</Badge>}
            {person.overdue && <Badge variant="warning">Been a while</Badge>}
          </div>
          <p className="text-xs text-[var(--muted-foreground)] mt-1">{since(person.daysSince)}</p>
          {bday && <p className="text-xs mt-1">{bday}</p>}
        </div>
        <button
          onClick={() => { if (confirm(`Remove ${person.name} and everything Aura noted about them?`)) remove.mutate(); }}
          aria-label={`Remove ${person.name}`}
          className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:text-red-500 hover:bg-red-500/10 transition-colors"
        >
          <TrashIcon size={14} />
        </button>
      </div>

      {person.notes.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-[var(--muted-foreground)]">
          {person.notes.map(n => <li key={n} className="line-clamp-2">• {n}</li>)}
        </ul>
      )}

      <div className="flex items-center gap-2 mt-3 flex-wrap">
        <select
          value={person.cadenceDays}
          onChange={e => change.mutate({ cadenceDays: Number(e.target.value) })}
          aria-label={`How often to catch up with ${person.name}`}
          className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--muted)]/30 focus:outline-none focus:border-violet-500/50"
        >
          {CADENCES.some(([d]) => d === person.cadenceDays) ? null : <option value={person.cadenceDays}>{person.cadence}</option>}
          {CADENCES.map(([d, label]) => <option key={d} value={d}>{label}</option>)}
        </select>
        {person.daysSince !== 0 && (
          <Button size="sm" variant="secondary" icon={<CheckIcon size={12} />} loading={change.isPending} onClick={() => change.mutate({ talked: true })}>
            We talked today
          </Button>
        )}
      </div>
      {(change.error || remove.error) && (
        <p role="alert" className="mt-2 text-xs text-red-500">{(change.error ?? remove.error)?.message}</p>
      )}
    </Card>
  );
}

export default function PeoplePage() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [relationship, setRelationship] = useState('');
  const { data, isLoading, isError } = useQuery<{ people: Person[] }>({
    queryKey: ['people'],
    queryFn: async () => {
      const res = await fetch('/api/people');
      if (!res.ok) throw new Error('Could not load');
      return res.json();
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/people', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, relationship }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not add');
    },
    onSuccess: () => { setName(''); setRelationship(''); queryClient.invalidateQueries({ queryKey: ['people'] }); },
  });

  const people = data?.people ?? [];
  const overdue = people.filter(p => p.overdue);
  const rest = people.filter(p => !p.overdue);

  return (
    <div className="h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <header className="shrink-0 glass border-b border-[var(--border)]/50 px-4 py-4 sticky top-0 z-10">
        <div className="flex items-center justify-between">
          <Link href="/chat" className="flex items-center gap-2 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">
            <ArrowLeftIcon size={16} />
            <span>Chat</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="text-lg" aria-hidden>💛</span>
            <h1 className="text-lg font-bold">People</h1>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
        <div className="max-w-2xl mx-auto space-y-4">
          <p className="text-xs text-[var(--muted-foreground)]">
            The people you care about. Choose how often you&apos;d like to catch up, and Aura will gently remind you
            when it&apos;s been a while. Tell Aura about time with someone (&ldquo;lunch with Ama&rdquo;) and it notes it here.
          </p>

          <form
            onSubmit={e => { e.preventDefault(); if (name.trim()) add.mutate(); }}
            className="flex gap-2 flex-wrap"
          >
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Name" aria-label="Name"
              className="flex-1 min-w-32 px-3 py-2 text-sm rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 focus:outline-none focus:border-violet-500/50" />
            <input value={relationship} onChange={e => setRelationship(e.target.value)} placeholder="Sister, friend…" aria-label="Relationship"
              className="w-36 px-3 py-2 text-sm rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 focus:outline-none focus:border-violet-500/50" />
            <Button type="submit" disabled={!name.trim()} loading={add.isPending}>Add</Button>
          </form>
          {add.error && <p role="alert" className="text-xs text-red-500">{add.error.message}</p>}

          {isLoading && <><Skeleton className="h-28 rounded-2xl" /><Skeleton className="h-28 rounded-2xl" /></>}
          {isError && <Card className="p-4 text-sm text-red-500">Couldn&apos;t load your people. Try again in a moment.</Card>}
          {data && people.length === 0 && (
            <EmptyState icon="💛" title="No one here yet" description="Add the people who matter to you, or just tell Aura about them in chat." />
          )}

          {overdue.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">Worth catching up with</h2>
              {overdue.map(p => <PersonCard key={p.id} person={p} />)}
            </section>
          )}
          {rest.length > 0 && (
            <section className="space-y-3">
              {overdue.length > 0 && <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">Everyone</h2>}
              {rest.map(p => <PersonCard key={p.id} person={p} />)}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
