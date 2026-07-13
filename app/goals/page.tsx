'use client';

import Link from 'next/link';

export default function GoalsPage() {
  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold">Goals & Habits 🎯</h1>
          <p className="text-[var(--muted-foreground)] mt-1">Track your progress toward what matters most.</p>
        </div>

        {/* Goals would be populated from memory */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Active Goals</h2>
          <div className="border border-dashed border-[var(--border)] rounded-xl p-8 text-center">
            <p className="text-3xl mb-3">🎯</p>
            <p className="font-medium">No goals set yet</p>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 max-w-sm mx-auto">
              Tell Aura about your goals and she&apos;ll track your progress, send reminders, and celebrate your wins.
            </p>
            <Link href="/chat" className="inline-block mt-4 px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 transition-colors">
              Set a goal with Aura
            </Link>
          </div>
        </section>

        {/* Habits */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Daily Habits</h2>
          <div className="space-y-2">
            {['Exercise 30 min', 'Drink 8 glasses of water', 'Sleep by 11pm', 'Read 20 pages', 'Meditate 10 min'].map((habit) => (
              <div key={habit} className="flex items-center gap-3 p-3 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)]/30 transition-colors">
                <div className="h-5 w-5 rounded border-2 border-[var(--border)] flex items-center justify-center">
                  {/* Unchecked */}
                </div>
                <span className="text-sm">{habit}</span>
              </div>
            ))}
          </div>
          <p className="text-xs text-[var(--muted-foreground)] mt-3">
            Tell Aura to add or modify habits. She&apos;ll track your streaks.
          </p>
        </section>
      </div>
    </div>
  );
}
