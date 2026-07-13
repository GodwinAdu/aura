'use client';

import Link from 'next/link';

export default function HealthPage() {
  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold">Health & Wellness 💚</h1>
          <p className="text-[var(--muted-foreground)] mt-1">Your body and mind, tracked over time.</p>
        </div>

        {/* Today's Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="border border-[var(--border)] rounded-xl p-4 text-center">
            <p className="text-2xl">😴</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">Sleep</p>
            <p className="text-lg font-bold mt-0.5">—</p>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 text-center">
            <p className="text-2xl">🏃</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">Exercise</p>
            <p className="text-lg font-bold mt-0.5">—</p>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 text-center">
            <p className="text-2xl">💧</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">Water</p>
            <p className="text-lg font-bold mt-0.5">—</p>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-4 text-center">
            <p className="text-2xl">⚡</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">Energy</p>
            <p className="text-lg font-bold mt-0.5">—</p>
          </div>
        </div>

        {/* Streaks */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Streaks 🔥</h2>
          <div className="grid grid-cols-3 gap-3">
            <div className="border border-[var(--border)] rounded-xl p-4 text-center">
              <p className="text-2xl font-bold">0</p>
              <p className="text-xs text-[var(--muted-foreground)]">days exercised</p>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-4 text-center">
              <p className="text-2xl font-bold">0</p>
              <p className="text-xs text-[var(--muted-foreground)]">days 7h+ sleep</p>
            </div>
            <div className="border border-[var(--border)] rounded-xl p-4 text-center">
              <p className="text-2xl font-bold">0</p>
              <p className="text-xs text-[var(--muted-foreground)]">days meditated</p>
            </div>
          </div>
        </section>

        {/* Log */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Today&apos;s Log</h2>
          <div className="border border-dashed border-[var(--border)] rounded-xl p-6 text-center">
            <p className="text-sm text-[var(--muted-foreground)]">
              Chat with Aura to log your health: &quot;I slept 7 hours&quot;, &quot;Went for a 30 min run&quot;, &quot;Feeling energized today&quot;
            </p>
            <Link href="/chat" className="text-xs text-violet-400 hover:underline mt-3 inline-block">
              Log with Aura →
            </Link>
          </div>
        </section>

        {/* Insights */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Insights</h2>
          <div className="border border-[var(--border)] rounded-xl p-5">
            <p className="text-sm text-[var(--muted-foreground)]">
              As you log more data, Aura will spot patterns: &quot;You sleep better on days you exercise&quot;, &quot;Your energy dips on Wednesdays&quot; — insights that help you optimize your life.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
