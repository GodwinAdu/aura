'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

export default function LifeDashboard() {
  const [greeting] = useState(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  });

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
  });

  const [briefing, setBriefing] = useState<string | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(false);

  const getBriefing = async () => {
    setLoadingBriefing(true);
    try {
      const res = await fetch('/api/agents/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: 'Give me a brief daily overview. What do you know about me? Any pending goals, habits to track, or reminders? Keep it short and actionable.',
          threadId: 'daily-briefing',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setBriefing(data.content);
      }
    } catch { /* OK */ }
    setLoadingBriefing(false);
  };

  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">{greeting} ✨</h1>
            <p className="text-[var(--muted-foreground)] mt-1">{today}</p>
          </div>
          <button
            onClick={getBriefing}
            disabled={loadingBriefing}
            className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 disabled:opacity-50 transition-colors"
          >
            {loadingBriefing ? 'Loading...' : '☀️ Get Briefing'}
          </button>
        </div>

        {/* Briefing Response */}
        {briefing && (
          <div className="border border-violet-500/20 rounded-xl p-5 bg-violet-500/5">
            <div className="flex items-start gap-3">
              <div className="h-6 w-6 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center shrink-0 mt-0.5">
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
              </div>
              <p className="text-sm whitespace-pre-wrap leading-relaxed">{briefing}</p>
            </div>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Link href="/chat" className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 transition-colors">
            <span className="text-2xl">💬</span>
            <p className="text-sm font-medium mt-2">Talk to Aura</p>
          </Link>
          <Link href="/goals" className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 transition-colors">
            <span className="text-2xl">🎯</span>
            <p className="text-sm font-medium mt-2">Goals & Habits</p>
          </Link>
          <Link href="/finance" className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 transition-colors">
            <span className="text-2xl">💰</span>
            <p className="text-sm font-medium mt-2">Finance</p>
          </Link>
          <Link href="/health" className="p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/30 transition-colors">
            <span className="text-2xl">💚</span>
            <p className="text-sm font-medium mt-2">Health</p>
          </Link>
        </div>

        {/* Domain Cards */}
        <div className="grid md:grid-cols-2 gap-4">
          <Link href="/documents" className="border border-[var(--border)] rounded-xl p-5 hover:border-violet-500/20 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-medium">Documents</h3>
              <span>📄</span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">Receipts, contracts, notes, templates</p>
          </Link>
          <Link href="/contacts" className="border border-[var(--border)] rounded-xl p-5 hover:border-violet-500/20 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-medium">People</h3>
              <span>👤</span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">Contacts, relationships, context</p>
          </Link>
          <Link href="/automations" className="border border-[var(--border)] rounded-xl p-5 hover:border-violet-500/20 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-medium">Automations</h3>
              <span>⚙️</span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">Recurring tasks and reminders</p>
          </Link>
          <Link href="/chat" className="border border-[var(--border)] rounded-xl p-5 hover:border-violet-500/20 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-medium">Knowledge</h3>
              <span>📚</span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)]">Research, learn, explore</p>
          </Link>
        </div>
      </div>
    </div>
  );
}
