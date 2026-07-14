'use client';

import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';

export default function FinancePage() {
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('food');
  const [description, setDescription] = useState('');
  const [response, setResponse] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Fetch finance-related memories
  const { data: memories, refetch } = useQuery({
    queryKey: ['finance-memories'],
    queryFn: async () => {
      const res = await fetch('/api/memories?tag=spent&limit=20');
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
        body: JSON.stringify({ input: message, threadId: 'finance' }),
      });
      if (res.ok) {
        const data = await res.json();
        setResponse(data.content);
        refetch(); // Refresh memories after action
      }
    } catch { /* OK */ }
    setLoading(false);
  };

  const logExpense = () => {
    if (!amount || !description) return;
    askAura(`I spent $${amount} on ${category}: ${description}`);
    setAmount('');
    setDescription('');
  };

  const entries = memories?.entries || [];

  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <h1 className="text-2xl font-bold">Finance 💰</h1>

        {/* Log Expense */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Log Expense</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-[var(--muted-foreground)] mb-1 block">Amount ($)</label>
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm outline-none focus:border-violet-500/50" />
            </div>
            <div>
              <label className="text-xs text-[var(--muted-foreground)] mb-1 block">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm outline-none">
                <option value="food">🍔 Food</option>
                <option value="transport">🚗 Transport</option>
                <option value="entertainment">🎬 Entertainment</option>
                <option value="shopping">🛍️ Shopping</option>
                <option value="bills">📄 Bills</option>
                <option value="health">🏥 Health</option>
                <option value="education">📚 Education</option>
                <option value="other">📦 Other</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[var(--muted-foreground)] mb-1 block">Description</label>
              <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && logExpense()} placeholder="What for..." className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm outline-none focus:border-violet-500/50" />
            </div>
          </div>
          <button onClick={logExpense} disabled={loading || !amount || !description} className="mt-3 px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 disabled:opacity-50">
            {loading ? 'Logging...' : 'Log Expense'}
          </button>
        </div>

        {/* Recent Activity (from memory) */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Recent Financial Activity</h2>
          {entries.length === 0 ? (
            <p className="text-sm text-[var(--muted-foreground)] text-center py-4">
              No financial data yet. Log expenses or tell Aura about your spending in chat.
            </p>
          ) : (
            <div className="space-y-2">
              {entries.slice(0, 10).map((entry: any, i: number) => (
                <div key={i} className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-[var(--muted)]/30">
                  <p className="text-sm truncate flex-1">{entry.content}</p>
                  <span className="text-xs text-[var(--muted-foreground)] shrink-0 ml-2">
                    {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => askAura('Give me a summary of all my expenses you know about. Group by category.')} disabled={loading} className="p-4 rounded-xl border border-[var(--border)] text-left hover:bg-[var(--muted)]/30 disabled:opacity-50">
            <span className="text-lg">📊</span>
            <p className="text-sm font-medium mt-1">Spending Summary</p>
          </button>
          <button onClick={() => askAura('Based on what you know about my spending, suggest a monthly budget.')} disabled={loading} className="p-4 rounded-xl border border-[var(--border)] text-left hover:bg-[var(--muted)]/30 disabled:opacity-50">
            <span className="text-lg">💡</span>
            <p className="text-sm font-medium mt-1">Budget Advice</p>
          </button>
        </div>

        {/* Response */}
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
