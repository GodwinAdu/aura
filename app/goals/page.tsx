'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

export default function GoalsPage() {
  const [goalInput, setGoalInput] = useState('');
  const [response, setResponse] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Fetch goal memories
  const { data: memories, refetch } = useQuery({
    queryKey: ['goal-memories'],
    queryFn: async () => {
      const res = await fetch('/api/memories?tag=goal&limit=20');
      if (res.ok) return res.json();
      return { entries: [] };
    },
    refetchInterval: 30000,
  });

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
        refetch();
      }
    } catch { /* OK */ }
    setLoading(false);
  };

  const addGoal = () => {
    if (!goalInput.trim()) return;
    askAura(`Set a new goal for me: ${goalInput}. Track it.`);
    setGoalInput('');
  };

  const entries = memories?.entries || [];

  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <h1 className="text-2xl font-bold">Goals & Habits 🎯</h1>

        {/* Add Goal */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Set a New Goal</h2>
          <div className="flex gap-2">
            <input type="text" value={goalInput} onChange={(e) => setGoalInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addGoal()} placeholder="e.g., Read 20 books, Run a marathon, Save $5000" className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm outline-none focus:border-violet-500/50" />
            <button onClick={addGoal} disabled={loading} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 disabled:opacity-50">
              {loading ? '...' : 'Set Goal'}
            </button>
          </div>
        </div>

        {/* Daily Habits */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Today&apos;s Habits</h2>
          <div className="space-y-2">
            {['Exercise 30 min', 'Drink 8 glasses water', 'Read 20 pages', 'Meditate 10 min', 'Sleep by 11pm'].map((habit) => (
              <div key={habit} className="flex items-center justify-between p-3 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)]/30">
                <span className="text-sm">{habit}</span>
                <div className="flex gap-2">
                  <button onClick={() => askAura(`I completed "${habit}" today. Log this habit.`)} disabled={loading} className="px-2 py-1 rounded text-xs bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-50">✅ Done</button>
                  <button onClick={() => askAura(`I missed "${habit}" today.`)} disabled={loading} className="px-2 py-1 rounded text-xs bg-red-500/10 text-red-400 hover:bg-red-500/20 disabled:opacity-50">❌ Skip</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Goals from memory */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Your Goals</h2>
          {entries.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)] text-center py-4">No goals saved yet. Set one above or tell Aura in chat.</p>
          ) : (
            <div className="space-y-2">
              {entries.slice(0, 10).map((entry: any, i: number) => (
                <div key={i} className="py-2 px-3 rounded-lg hover:bg-[var(--muted)]/30">
                  <p className="text-sm">{entry.content}</p>
                  <span className="text-xs text-[var(--muted-foreground)]">
                    {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Progress */}
        <button onClick={() => askAura('Give me a summary of all my goals and habit progress.')} disabled={loading} className="w-full py-3 rounded-xl border border-[var(--border)] text-sm hover:bg-[var(--muted)]/30 disabled:opacity-50">
          📊 Get Progress Summary
        </button>

        {/* Response */}
        {response && (
          <div className="border border-violet-500/20 rounded-xl p-5 bg-violet-500/5">
            <p className="text-sm whitespace-pre-wrap leading-relaxed">{response}</p>
          </div>
        )}
      </div>
    </div>
  );
}
