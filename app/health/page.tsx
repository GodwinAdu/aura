'use client';

import { useState } from 'react';

export default function HealthPage() {
  const [response, setResponse] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sleepHours, setSleepHours] = useState('');
  const [mood, setMood] = useState('');
  const [energy, setEnergy] = useState('');

  const askAura = async (message: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/agents/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: message, threadId: 'health' }),
      });
      if (res.ok) {
        const data = await res.json();
        setResponse(data.content);
      }
    } catch { /* OK */ }
    setLoading(false);
  };

  const logWellness = () => {
    const parts = [];
    if (sleepHours) parts.push(`I slept ${sleepHours} hours last night`);
    if (mood) parts.push(`My mood is ${mood}`);
    if (energy) parts.push(`Energy level: ${energy}/10`);

    if (parts.length === 0) return;
    askAura(parts.join('. ') + '. Log this for my health tracking.');
    setSleepHours('');
    setMood('');
    setEnergy('');
  };

  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <h1 className="text-2xl font-bold">Health & Wellness 💚</h1>

        {/* Daily Log */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Daily Check-in</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-[var(--muted-foreground)] mb-1 block">😴 Hours Slept</label>
              <input
                type="number"
                value={sleepHours}
                onChange={(e) => setSleepHours(e.target.value)}
                placeholder="7"
                min="0" max="24" step="0.5"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm outline-none focus:border-violet-500/50"
              />
            </div>
            <div>
              <label className="text-xs text-[var(--muted-foreground)] mb-1 block">😊 Mood</label>
              <select
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm outline-none"
              >
                <option value="">Select...</option>
                <option value="great">😊 Great</option>
                <option value="good">🙂 Good</option>
                <option value="okay">😐 Okay</option>
                <option value="tired">😴 Tired</option>
                <option value="stressed">😤 Stressed</option>
                <option value="anxious">😰 Anxious</option>
                <option value="sad">😢 Sad</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[var(--muted-foreground)] mb-1 block">⚡ Energy (1-10)</label>
              <input
                type="number"
                value={energy}
                onChange={(e) => setEnergy(e.target.value)}
                placeholder="7"
                min="1" max="10"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--muted)]/50 px-3 py-2 text-sm outline-none focus:border-violet-500/50"
              />
            </div>
          </div>
          <button
            onClick={logWellness}
            disabled={loading || (!sleepHours && !mood && !energy)}
            className="mt-3 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-500 disabled:opacity-50"
          >
            {loading ? 'Logging...' : 'Log Today\'s Wellness'}
          </button>
        </div>

        {/* Quick Log Buttons */}
        <div className="border border-[var(--border)] rounded-xl p-5">
          <h2 className="text-sm font-semibold mb-3">Quick Log</h2>
          <div className="flex flex-wrap gap-2">
            {[
              { label: '🏃 Exercised', msg: 'I exercised today. Log this habit as completed.' },
              { label: '💧 8 glasses water', msg: 'I drank 8 glasses of water today. Log this.' },
              { label: '🧘 Meditated', msg: 'I meditated today. Log this habit.' },
              { label: '📖 Read 20 pages', msg: 'I read 20 pages today. Log reading habit.' },
              { label: '🚶 10k steps', msg: 'I walked 10,000 steps today. Log this.' },
              { label: '🥗 Ate healthy', msg: 'I ate healthy today, mostly whole foods. Log nutrition.' },
            ].map((item) => (
              <button
                key={item.label}
                onClick={() => askAura(item.msg)}
                disabled={loading}
                className="px-3 py-2 rounded-lg border border-[var(--border)] text-sm hover:bg-emerald-500/10 hover:border-emerald-500/30 disabled:opacity-50 transition-colors"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Insights */}
        <button
          onClick={() => askAura('Give me a health and wellness summary. What patterns do you see in my sleep, exercise, and mood? Any recommendations?')}
          disabled={loading}
          className="w-full py-3 rounded-xl border border-[var(--border)] text-sm hover:bg-[var(--muted)]/30 disabled:opacity-50"
        >
          📊 Get Health Insights
        </button>

        {/* Response */}
        {response && (
          <div className="border border-emerald-500/20 rounded-xl p-5 bg-emerald-500/5">
            <div className="flex items-start gap-3">
              <div className="h-6 w-6 rounded-lg bg-gradient-to-br from-emerald-500 to-green-600 flex items-center justify-center shrink-0 mt-0.5">
                💚
              </div>
              <p className="text-sm whitespace-pre-wrap leading-relaxed">{response}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
