'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftIcon, SparklesIcon } from '../components/icons';
import { Card, Skeleton } from '../components/ui';
import type { Insights } from '@/lib/insights';

/*
 * Patterns in what the user shared (lib/insights.ts). Every chart here has one series, so one hue
 * (the reference palette's violet, stepped for light and dark), no legend, values in text colors,
 * a tooltip on hover or focus, and a table view of the days.
 */
const VIZ_STYLE = `
.viz { --viz-series: #6a4ce2; --viz-empty: rgba(113,113,122,.35); }
.dark .viz { --viz-series: #9887ef; --viz-empty: rgba(161,161,170,.3); }
`;

function money(amount: number, currency: string) {
  return `${currency ? `${currency} ` : ''}${amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function Delta({ now, before, unit = '', lowerIsBetter = false }: { now: number | null; before: number | null; unit?: string; lowerIsBetter?: boolean }) {
  if (now === null || before === null || before === 0) return null;
  const diff = Math.round((now - before) * 10) / 10;
  if (diff === 0) return <span className="text-[11px] text-[var(--muted-foreground)]">same as before</span>;
  const good = lowerIsBetter ? diff < 0 : diff > 0;
  return (
    <span className={`text-[11px] ${good ? 'text-emerald-500' : 'text-[var(--muted-foreground)]'}`}>
      {diff > 0 ? '▲' : '▼'} {Math.abs(diff)}{unit} vs before
    </span>
  );
}

function StatTile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-[11px] text-[var(--muted-foreground)]">{label}</p>
      <p className="text-2xl font-semibold mt-1 tabular-nums">{value}</p>
      <div className="h-4 mt-0.5">{children}</div>
    </Card>
  );
}

/** Vertical bars, one per day; a day with no data shows a faint dash, not a zero bar */
function DayBars({ days, value, max, format, label }: {
  days: Insights['days'];
  value: (d: Insights['days'][number]) => number | null;
  max: number;
  format: (v: number) => string;
  label: string;
}) {
  const many = days.length > 10;
  return (
    <div role="img" aria-label={label}>
      <div className="relative h-36 flex items-end gap-[2px] border-b border-[var(--border)]">
        {/* Recessive grid: half and full */}
        <div className="absolute inset-x-0 top-0 border-t border-dashed border-[var(--border)]/60 pointer-events-none" />
        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--border)]/40 pointer-events-none" />
        {days.map(d => {
          const v = value(d);
          const text = `${d.weekday} ${d.date.slice(5)}: ${v === null ? 'nothing shared' : format(v)}`;
          return (
            <div key={d.date} tabIndex={0} aria-label={text} className="group relative flex-1 h-full flex items-end justify-center outline-none">
              {v === null || v === 0
                ? <div className="w-full max-w-8 h-[2px] rounded-full" style={{ background: 'var(--viz-empty)' }} />
                : <div className="w-full max-w-8 rounded-t-[4px] transition-opacity group-hover:opacity-80" style={{ height: `${Math.max(3, (v / max) * 100)}%`, background: 'var(--viz-series)' }} />}
              <div className="pointer-events-none absolute bottom-full mb-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[var(--foreground)] text-[var(--background)] text-[11px] px-2 py-1 opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity z-10">
                {text}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex gap-[2px] mt-1">
        {days.map((d, i) => (
          <span key={d.date} className="flex-1 text-center text-[10px] text-[var(--muted-foreground)]">
            {many ? (i % 5 === 0 || i === days.length - 1 ? d.date.slice(8) : '') : d.weekday}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars with the name and value as text (the bar only shows the size) */
function RowBars({ rows, max }: { rows: { name: string; value: number; text: string }[]; max: number }) {
  return (
    <ul className="space-y-2.5">
      {rows.map(r => (
        <li key={r.name}>
          <div className="flex items-baseline justify-between text-xs mb-1">
            <span className="truncate">{r.name}</span>
            <span className="tabular-nums text-[var(--muted-foreground)] ml-3 shrink-0">{r.text}</span>
          </div>
          <div className="h-2 rounded-full bg-[var(--muted)]/50 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: 'var(--viz-series)' }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </Card>
  );
}

export default function InsightsPage() {
  const [span, setSpan] = useState<7 | 30>(7);
  const [table, setTable] = useState(false);
  const { data, isLoading, isError } = useQuery<Insights>({
    queryKey: ['insights', span],
    queryFn: async () => {
      const res = await fetch(`/api/insights?days=${span}`);
      if (!res.ok) throw new Error('Could not load insights');
      return res.json();
    },
  });

  const anyEnergy = data?.days.some(d => d.energy !== null);
  const anySpending = (data?.money.spent ?? 0) > 0;
  const periodWord = span === 7 ? 'week' : '30 days';

  return (
    <div className="viz h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <style>{VIZ_STYLE}</style>
      <header className="shrink-0 glass border-b border-[var(--border)]/50 px-4 py-4 sticky top-0 z-10">
        <div className="flex items-center justify-between">
          <Link href="/chat" className="flex items-center gap-2 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">
            <ArrowLeftIcon size={16} />
            <span>Chat</span>
          </Link>
          <div className="flex items-center gap-2">
            <SparklesIcon size={20} className="text-violet-400" />
            <h1 className="text-lg font-bold">Insights</h1>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
        <div className="max-w-2xl mx-auto space-y-4">
          {/* Period: one control, above everything it filters */}
          <div className="flex items-center justify-between">
            <p className="text-xs text-[var(--muted-foreground)]">
              {data ? `${data.from} to ${data.to}` : ' '}
            </p>
            <div className="flex rounded-xl border border-[var(--border)] p-1 gap-1" role="group" aria-label="Period">
              {([7, 30] as const).map(n => (
                <button key={n} onClick={() => setSpan(n)} aria-pressed={span === n}
                  className={`px-3 py-1 text-xs rounded-lg transition-colors ${span === n ? 'bg-violet-600 text-white' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}`}>
                  {n === 7 ? 'Week' : '30 days'}
                </button>
              ))}
            </div>
          </div>

          {isLoading && <><Skeleton className="h-24 rounded-2xl" /><Skeleton className="h-48 rounded-2xl" /></>}
          {isError && <Card className="p-4 text-sm text-red-500">Couldn&apos;t load your insights. Try again in a moment.</Card>}

          {data && (
            <>
              {/* In words first */}
              <Card variant="gradient" className="p-4">
                <ul className="space-y-1.5">
                  {data.observations.map(o => <li key={o} className="text-sm leading-relaxed">{o}</li>)}
                </ul>
              </Card>

              <div className="grid grid-cols-2 gap-3">
                <StatTile label="Moments shared" value={String(data.journal.entries)}>
                  <Delta now={data.journal.entries} before={data.journal.previousEntries} />
                </StatTile>
                <StatTile label="Average energy" value={data.mood.averageEnergy === null ? '–' : `${data.mood.averageEnergy}/10`}>
                  <Delta now={data.mood.averageEnergy} before={data.mood.previousAverageEnergy} />
                </StatTile>
                <StatTile label="Days you shared" value={`${data.journal.daysShared} of ${data.days.length}`} />
                <StatTile label="Spent" value={anySpending ? money(data.money.spent, data.money.currency) : '–'}>
                  {anySpending && <Delta now={data.money.spent} before={data.money.previousSpent} lowerIsBetter />}
                </StatTile>
              </div>

              {anyEnergy && (
                <Section title="Energy by day" aside={<span className="text-[11px] text-[var(--muted-foreground)]">out of 10</span>}>
                  <DayBars days={data.days} value={d => d.energy} max={10} format={v => `${v}/10`} label={`Energy by day over the ${periodWord}`} />
                </Section>
              )}

              <Section
                title="Moments shared each day"
                aside={
                  <button onClick={() => setTable(t => !t)} className="text-[11px] text-violet-500 hover:text-violet-400">
                    {table ? 'Show chart' : 'Show table'}
                  </button>
                }
              >
                {table ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="text-[var(--muted-foreground)]">
                        <tr className="text-left">
                          <th className="font-medium py-1">Day</th><th className="font-medium">Moments</th><th className="font-medium">Energy</th>
                          <th className="font-medium">Moods</th><th className="font-medium">Habits</th><th className="font-medium">Spent</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.days.map(d => (
                          <tr key={d.date} className="border-t border-[var(--border)]/50">
                            <td className="py-1.5">{d.weekday} {d.date.slice(5)}</td>
                            <td>{d.entries || '–'}</td>
                            <td>{d.energy ?? '–'}</td>
                            <td className="max-w-28 truncate">{d.moods.join(', ') || '–'}</td>
                            <td>{d.habitsDone || '–'}</td>
                            <td>{d.spent ? money(d.spent, data.money.currency) : '–'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <DayBars days={data.days} value={d => d.entries || null}
                    max={Math.max(4, ...data.days.map(d => d.entries))}
                    format={v => `${v} moment${v === 1 ? '' : 's'}`} label={`Moments shared each day over the ${periodWord}`} />
                )}
              </Section>

              {data.habits.length > 0 && (
                <Section title="Habits">
                  <RowBars max={data.days.length} rows={data.habits.map(h => ({
                    name: h.label, value: h.done,
                    text: `${h.done} of ${data.days.length} days${h.streak >= 2 ? ` · ${h.streak}-day streak` : ''}`,
                  }))} />
                </Section>
              )}

              {data.journal.byKind.length > 0 && (
                <Section title="What you shared about">
                  <RowBars max={data.journal.byKind[0].count} rows={data.journal.byKind.slice(0, 8).map(k => ({
                    name: k.kind[0].toUpperCase() + k.kind.slice(1), value: k.count, text: String(k.count),
                  }))} />
                </Section>
              )}

              {anySpending && (
                <Section title="Spending by category">
                  <RowBars max={data.money.byCategory[0].amount} rows={data.money.byCategory.slice(0, 8).map(c => ({
                    name: c.category, value: c.amount, text: money(c.amount, data.money.currency),
                  }))} />
                </Section>
              )}

              {(data.journal.wins.length > 0 || data.journal.gratitude.length > 0 || data.journal.worries.length > 0) && (
                <Section title={`Your ${periodWord} in moments`}>
                  <div className="space-y-3 text-sm">
                    {[['🏆 Wins', data.journal.wins], ['🙏 Grateful for', data.journal.gratitude], ['🌧️ On your mind', data.journal.worries]]
                      .filter(([, items]) => (items as string[]).length > 0)
                      .map(([title, items]) => (
                        <div key={title as string}>
                          <p className="text-xs font-medium text-[var(--muted-foreground)] mb-1">{title as string}</p>
                          <ul className="space-y-1">{(items as string[]).map(t => <li key={t}>{t}</li>)}</ul>
                        </div>
                      ))}
                  </div>
                </Section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
