'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function LifeDashboard() {
  const [greeting] = useState(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  });

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold">{greeting} ✨</h1>
          <p className="text-[var(--muted-foreground)] mt-1">{today}</p>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Link href="/chat" className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 transition-colors">
            <span className="text-2xl">💬</span>
            <p className="text-sm font-medium mt-2">Talk to Aura</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Ask anything</p>
          </Link>
          <Link href="/goals" className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 transition-colors">
            <span className="text-2xl">🎯</span>
            <p className="text-sm font-medium mt-2">Goals</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Track progress</p>
          </Link>
          <Link href="/finance" className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 transition-colors">
            <span className="text-2xl">💰</span>
            <p className="text-sm font-medium mt-2">Finance</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Budget & spending</p>
          </Link>
          <Link href="/health" className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 transition-colors">
            <span className="text-2xl">💚</span>
            <p className="text-sm font-medium mt-2">Health</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Wellness log</p>
          </Link>
        </div>

        {/* Today's Schedule */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Today&apos;s Schedule</h2>
          <div className="border border-[var(--border)] rounded-xl p-6 text-center">
            <p className="text-[var(--muted-foreground)] text-sm">No events scheduled for today.</p>
            <Link href="/chat" className="text-xs text-violet-400 hover:underline mt-2 inline-block">
              Ask Aura to add something →
            </Link>
          </div>
        </section>

        {/* Priorities */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Top Priorities</h2>
          <div className="border border-[var(--border)] rounded-xl p-6 text-center">
            <p className="text-[var(--muted-foreground)] text-sm">Tell Aura your goals and she&apos;ll track them here.</p>
            <Link href="/chat" className="text-xs text-violet-400 hover:underline mt-2 inline-block">
              Set your first goal →
            </Link>
          </div>
        </section>

        {/* Wellness */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Wellness Check</h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="border border-[var(--border)] rounded-xl p-4 text-center">
              <p className="text-2xl">😴</p>
              <p className="text-xs text-[var(--muted-foreground)] mt-1">Sleep</p>
              <p className="text-sm font-medium mt-0.5">—</p>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-4 text-center">
              <p className="text-2xl">🏃</p>
              <p className="text-xs text-[var(--muted-foreground)] mt-1">Exercise</p>
              <p className="text-sm font-medium mt-0.5">—</p>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-4 text-center">
              <p className="text-2xl">💧</p>
              <p className="text-xs text-[var(--muted-foreground)] mt-1">Water</p>
              <p className="text-sm font-medium mt-0.5">—</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
