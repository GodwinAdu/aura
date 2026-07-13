'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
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

  // Quick action — send a message to Aura
  const quickAsk = useMutation({
    mutationFn: async (message: string) => {
      const res = await fetch('http://localhost:4555/agents/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: message, threadId: 'life-dashboard' }),
      });
      return res.json();
    },
  });

  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">{greeting} ✨</h1>
            <p className="text-[var(--muted-foreground)] mt-1">{today}</p>
          </div>
          <Link href="/chat" className="px-3 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 transition-colors">
            Talk to Aura
          </Link>
        </div>

        {/* Quick Actions Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            onClick={() => quickAsk.mutate('Give me a brief daily briefing. What should I focus on today?')}
            className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 hover:bg-[var(--muted)]/30 transition-all text-left"
          >
            <span className="text-2xl">☀️</span>
            <p className="text-sm font-medium mt-2">Daily Briefing</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Get today&apos;s plan</p>
          </button>
          <button
            onClick={() => quickAsk.mutate('What are my top 3 priorities for today?')}
            className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 hover:bg-[var(--muted)]/30 transition-all text-left"
          >
            <span className="text-2xl">🎯</span>
            <p className="text-sm font-medium mt-2">Priorities</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Top 3 for today</p>
          </button>
          <button
            onClick={() => quickAsk.mutate('Show my schedule for today')}
            className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 hover:bg-[var(--muted)]/30 transition-all text-left"
          >
            <span className="text-2xl">📅</span>
            <p className="text-sm font-medium mt-2">Schedule</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Today&apos;s events</p>
          </button>
          <button
            onClick={() => quickAsk.mutate('Do a quick wellness check-in with me')}
            className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 hover:bg-[var(--muted)]/30 transition-all text-left"
          >
            <span className="text-2xl">💚</span>
            <p className="text-sm font-medium mt-2">Wellness</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">Quick check-in</p>
          </button>
        </div>

        {/* Quick response area */}
        {quickAsk.isPending && (
          <div className="border border-[var(--border)] rounded-xl p-5 animate-pulse">
            <div className="flex items-center gap-2">
              <div className="h-5 w-5 rounded bg-violet-500/20 animate-bounce" />
              <p className="text-sm text-[var(--muted-foreground)]">Aura is thinking...</p>
            </div>
          </div>
        )}

        {quickAsk.data && (
          <div className="border border-violet-500/20 rounded-xl p-5 bg-violet-500/5 animate-fade-in">
            <div className="flex items-start gap-3">
              <div className="h-6 w-6 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center shrink-0 mt-0.5">
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
              </div>
              <div className="flex-1">
                <p className="text-sm whitespace-pre-wrap leading-relaxed">{quickAsk.data.content}</p>
              </div>
            </div>
          </div>
        )}

        {/* Domain Cards */}
        <div className="grid md:grid-cols-2 gap-4">
          <Link href="/goals" className="border border-[var(--border)] rounded-xl p-5 hover:border-violet-500/20 transition-colors">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-medium">Goals & Habits</h3>
              <span className="text-lg">🎯</span>
            </div>
            <p className="text-sm text-[var(--muted-foreground)]">Track your progress toward what matters.</p>
            <div className="mt-3 flex gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[var(--muted)] text-[10px]">0 active goals</span>
              <span className="px-2 py-0.5 rounded-full bg-[var(--muted)] text-[10px]">0 day streak</span>
            </div>
          </Link>

          <Link href="/finance" className="border border-[var(--border)] rounded-xl p-5 hover:border-violet-500/20 transition-colors">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-medium">Finance</h3>
              <span className="text-lg">💰</span>
            </div>
            <p className="text-sm text-[var(--muted-foreground)]">Budget, spending, and subscriptions.</p>
            <div className="mt-3 flex gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[var(--muted)] text-[10px]">$0 spent today</span>
            </div>
          </Link>

          <Link href="/health" className="border border-[var(--border)] rounded-xl p-5 hover:border-violet-500/20 transition-colors">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-medium">Health & Wellness</h3>
              <span className="text-lg">💚</span>
            </div>
            <p className="text-sm text-[var(--muted-foreground)]">Sleep, exercise, nutrition, and energy.</p>
            <div className="mt-3 flex gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[var(--muted)] text-[10px]">No data yet</span>
            </div>
          </Link>

          <Link href="/chat" className="border border-[var(--border)] rounded-xl p-5 hover:border-violet-500/20 transition-colors">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-medium">Knowledge</h3>
              <span className="text-lg">📚</span>
            </div>
            <p className="text-sm text-[var(--muted-foreground)]">Research, learn, and explore topics.</p>
            <div className="mt-3 flex gap-2">
              <span className="px-2 py-0.5 rounded-full bg-[var(--muted)] text-[10px]">Ask Aura anything</span>
            </div>
          </Link>
        </div>

        {/* Recent Memory */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">What Aura Knows About You</h2>
          <div className="border border-[var(--border)] rounded-xl p-5">
            <p className="text-sm text-[var(--muted-foreground)]">
              As you chat with Aura, she builds a memory of who you are — your name, preferences, goals, habits, and life context. This makes every interaction more personal over time.
            </p>
            <Link href="/chat" className="text-xs text-violet-400 hover:underline mt-3 inline-block">
              Start building your personal context →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
