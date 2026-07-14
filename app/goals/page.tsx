'use client';

import { useState } from 'react';

export default function GoalsPage() {
  const [goalInput, setGoalInput] = useState('');
  const [habitInput, setHabitInput] = useState('');
  const [response, setResponse] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const askAura = async (message: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/agents/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: message, threadId: 'goals' }),
      });
      if (res.ok) {
        const data = await res.json();
        setResponse(data.content);
      }
    } catch { /* OK */ }
    setLoading(false);
  };

  const addGoal = () => {
    if (!goalInput.trim()) return;
    askAura(`Set a new goal for me: ${goalInput}`);
    setGoalInput('');
  };

  const logHabit = (habit: string, done: boolean) => {
    askAura(`Log habit: I ${done ? 'completed' : 'missed'} "${habit}" today`);
  };

  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <h1 className="text-2xl font-bold">Goals & Habits 🎯</h1>

        {/* Add Goal */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Set a New Goal</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addGoal()}
              placeholder="e.g., Read 20 books this year, Run a marathon, Save $5000"
              className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm outline-none focus:border-violet-500/50"
            />
            <button onClick={addGoal} disabled={loading} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 disabled:opacity-50">
              {loading ? '...' : 'Set Goal'}
            </button>
          </div>
        </div>

        {/* Daily Habits */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Today&apos;s Habits</h2>
          <div className="space-y-2">
            {['Exercise 30 min', 'Drink 8 glasses of water', 'Read 20 pages', 'Meditate 10 min', 'Sleep by 11pm'].map((habit) => (
              <div key={habit} className="flex items-center justify-between p-3 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)]/30">
                <span className="text-sm">{habit}</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => logHabit(habit, true)}
                    className="px-2 py-1 rounded text-xs bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                  >
                    ✅ Done
                  </button>
                  <button
                    onClick={() => logHabit(habit, false)}
                    className="px-2 py-1 rounded text-xs bg-red-500/10 text-red-400 hover:bg-red-500/20"
                  >
                    ❌ Skip
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Ask for progress */}
        <button
          onClick={() => askAura('Give me a summary of my goals and habit progress. What have I logged so far?')}
          disabled={loading}
          className="w-full py-3 rounded-xl border border-[var(--border)] text-sm hover:bg-[var(--muted)]/30 disabled:opacity-50"
        >
          📊 Get Progress Summary
        </button>

        {/* Aura Response */}
        {response && (
          <div className="border border-violet-500/20 rounded-xl p-5 bg-violet-500/5">
            <div className="flex items-start gap-3">
              <div className="h-6 w-6 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center shrink-0 mt-0.5">
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
              </div>
              <p className="text-sm whitespace-pre-wrap leading-relaxed">{response}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
