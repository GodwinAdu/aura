'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

interface LoopTrace {
  id: string;
  goal: string;
  status: 'completed' | 'failed' | 'timeout' | 'max_iterations';
  iterations: number;
  toolsUsed: string[];
  duration: number; // ms
  startedAt: string;
  steps?: {
    thought: string;
    action: string;
    result: string;
    evaluation: string;
  }[];
}

export default function ActivityPage() {
  const [expandedTrace, setExpandedTrace] = useState<string | null>(null);

  // Load all threads (conversations + trigger threads)
  const { data: threadsData, isLoading: threadsLoading } = useQuery({
    queryKey: ['all-threads'],
    queryFn: async () => {
      const res = await fetch('/api/threads');
      return res.ok ? res.json() : { threads: [] };
    },
  });

  // Load notifications history
  const { data: notifsData } = useQuery({
    queryKey: ['all-notifications'],
    queryFn: async () => {
      const res = await fetch('/api/notifications');
      return res.ok ? res.json() : { notifications: [] };
    },
  });

  // Load loop traces
  const { data: tracesData, isLoading: tracesLoading } = useQuery({
    queryKey: ['loop-traces'],
    queryFn: async () => {
      const res = await fetch('/api/activity');
      return res.ok ? res.json() : { traces: [] };
    },
    refetchInterval: 30000,
  });

  const threads = threadsData?.threads || [];
  const notifications = notifsData?.notifications || [];
  const traces: LoopTrace[] = tracesData?.traces || [];

  // Separate user conversations from trigger activity
  const userThreads = threads.filter((t: any) => !t.id?.startsWith('trigger_'));
  const triggerThreads = threads.filter((t: any) => t.id?.startsWith('trigger_'));

  // Compute tool usage stats from traces
  const toolUsageMap: Record<string, number> = {};
  traces.forEach((trace) => {
    (trace.toolsUsed || []).forEach((tool) => {
      toolUsageMap[tool] = (toolUsageMap[tool] || 0) + 1;
    });
  });
  const toolUsage = Object.entries(toolUsageMap)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 8);
  const maxToolCount = toolUsage.length > 0 ? toolUsage[0][1] : 1;

  return (
    <div className="h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <header className="shrink-0 border-b border-[var(--border)] px-4 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Activity 📜</h1>
          <p className="text-[11px] text-[var(--muted-foreground)]">Loop traces, autonomous actions &amp; conversations</p>
        </div>
        <Link href="/chat" className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-3 py-1.5 rounded-lg border border-[var(--border)]">← Chat</Link>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-2xl mx-auto space-y-6">

          {/* Loop Traces */}
          <section>
            <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Agent Loop Traces</h2>
            {tracesLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="border border-[var(--border)] rounded-lg p-3 animate-pulse">
                    <div className="h-4 bg-[var(--muted)] rounded w-2/3 mb-2" />
                    <div className="h-3 bg-[var(--muted)] rounded w-1/3" />
                  </div>
                ))}
              </div>
            ) : traces.length === 0 ? (
              <div className="border border-dashed border-[var(--border)] rounded-xl p-6 text-center">
                <p className="text-sm text-[var(--muted-foreground)]">No loop traces yet. When the agent executes multi-step reasoning loops, they&apos;ll appear here.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {traces.slice(0, 20).map((trace) => (
                  <div key={trace.id} className="border border-[var(--border)] rounded-lg overflow-hidden">
                    <button
                      onClick={() => setExpandedTrace(expandedTrace === trace.id ? null : trace.id)}
                      className="w-full text-left p-3 hover:bg-[var(--muted)]/30 transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <StatusBadge status={trace.status} />
                          <p className="text-sm font-medium truncate">{trace.goal}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 ml-3">
                          <span className="text-[10px] text-[var(--muted-foreground)]">{trace.iterations} iter</span>
                          <span className="text-[10px] text-[var(--muted-foreground)]">{formatDuration(trace.duration)}</span>
                          <svg
                            width="12" height="12" viewBox="0 0 16 16" fill="none"
                            className={`text-[var(--muted-foreground)] transition-transform ${expandedTrace === trace.id ? 'rotate-180' : ''}`}
                          >
                            <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                        {trace.toolsUsed?.slice(0, 4).map((tool) => (
                          <span key={tool} className="text-[9px] px-1.5 py-0.5 rounded-full bg-violet-500/10 text-violet-400">{tool}</span>
                        ))}
                        {(trace.toolsUsed?.length || 0) > 4 && (
                          <span className="text-[9px] text-[var(--muted-foreground)]">+{trace.toolsUsed.length - 4} more</span>
                        )}
                        <span className="text-[9px] text-[var(--muted-foreground)] ml-auto">{timeAgo(trace.startedAt)}</span>
                      </div>
                    </button>

                    {/* Expanded Steps */}
                    {expandedTrace === trace.id && trace.steps && (
                      <div className="border-t border-[var(--border)] px-3 py-2 space-y-2 bg-[var(--muted)]/20">
                        {trace.steps.map((step, idx) => (
                          <div key={idx} className="border border-[var(--border)] rounded-md p-2.5 text-xs space-y-1.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-bold text-[var(--muted-foreground)]">#{idx + 1}</span>
                              <span className="text-violet-400 font-medium">{step.action}</span>
                            </div>
                            {step.thought && (
                              <p className="text-[var(--muted-foreground)]"><span className="font-medium text-[var(--foreground)]">Think:</span> {step.thought}</p>
                            )}
                            {step.result && (
                              <p className="text-[var(--muted-foreground)]"><span className="font-medium text-emerald-400">Result:</span> {step.result}</p>
                            )}
                            {step.evaluation && (
                              <p className="text-[var(--muted-foreground)]"><span className="font-medium text-amber-400">Eval:</span> {step.evaluation}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Tool Usage Chart */}
          {toolUsage.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Tool Usage</h2>
              <div className="border border-[var(--border)] rounded-lg p-4 space-y-2">
                {toolUsage.map(([tool, count]) => (
                  <div key={tool} className="flex items-center gap-3">
                    <span className="text-[11px] text-[var(--muted-foreground)] w-28 truncate shrink-0">{tool}</span>
                    <div className="flex-1 h-4 bg-[var(--muted)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-violet-500/60 rounded-full transition-all"
                        style={{ width: `${(count / maxToolCount) * 100}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-[var(--muted-foreground)] w-6 text-right">{count}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Autonomous Actions */}
          <section>
            <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Autonomous Actions</h2>
            {triggerThreads.length === 0 && notifications.length === 0 ? (
              <div className="border border-dashed border-[var(--border)] rounded-xl p-6 text-center">
                <p className="text-sm text-[var(--muted-foreground)]">No autonomous actions yet. Triggers will fire on schedule and show here.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {triggerThreads.map((thread: any) => (
                  <div key={thread.id} className="border border-[var(--border)] rounded-lg p-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">{getTriggerIcon(thread.id)}</span>
                        <div>
                          <p className="text-sm font-medium">{formatTriggerName(thread.id)}</p>
                          <p className="text-[10px] text-[var(--muted-foreground)]">{thread.messageCount || 0} executions</p>
                        </div>
                      </div>
                      <span className="text-[10px] text-[var(--muted-foreground)]">{thread.updatedAt ? timeAgo(thread.updatedAt) : ''}</span>
                    </div>
                  </div>
                ))}

                {notifications.slice(0, 5).map((n: any) => (
                  <div key={n.id} className="border border-[var(--border)] rounded-lg p-3">
                    <div className="flex items-start gap-2">
                      <span className="text-sm mt-0.5">{n.priority === 'urgent' ? '🚨' : n.priority === 'high' ? '⚠️' : '🔔'}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{n.title}</p>
                        <p className="text-xs text-[var(--muted-foreground)] line-clamp-2">{n.body}</p>
                      </div>
                      <span className="text-[9px] text-[var(--muted-foreground)] shrink-0">{timeAgo(n.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Conversations */}
          <section>
            <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Conversations</h2>
            {threadsLoading ? (
              <div className="flex justify-center py-8">
                <div className="h-5 w-5 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
              </div>
            ) : userThreads.length === 0 ? (
              <div className="border border-dashed border-[var(--border)] rounded-xl p-6 text-center">
                <p className="text-sm text-[var(--muted-foreground)]">No conversations yet. Start chatting with Aura!</p>
              </div>
            ) : (
              <div className="space-y-2">
                {userThreads.map((thread: any) => (
                  <Link key={thread.id} href="/chat" className="block border border-[var(--border)] rounded-lg p-3 hover:bg-[var(--muted)]/30 transition-colors">
                    <div className="flex items-center justify-between">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{thread.title || 'Chat'}</p>
                        {thread.lastMessage && <p className="text-xs text-[var(--muted-foreground)] truncate mt-0.5">{thread.lastMessage}</p>}
                      </div>
                      <div className="shrink-0 ml-3 text-right">
                        <p className="text-[10px] text-[var(--muted-foreground)]">{thread.messageCount || 0} msgs</p>
                        <p className="text-[10px] text-[var(--muted-foreground)]">{thread.updatedAt ? timeAgo(thread.updatedAt) : ''}</p>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Stats */}
          <section>
            <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Stats</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="border border-[var(--border)] rounded-lg p-3 text-center">
                <p className="text-xl font-bold">{threads.length}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">Total threads</p>
              </div>
              <div className="border border-[var(--border)] rounded-lg p-3 text-center">
                <p className="text-xl font-bold">{triggerThreads.length}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">Triggers run</p>
              </div>
              <div className="border border-[var(--border)] rounded-lg p-3 text-center">
                <p className="text-xl font-bold">{traces.length}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">Loop traces</p>
              </div>
              <div className="border border-[var(--border)] rounded-lg p-3 text-center">
                <p className="text-xl font-bold">{notifications.length}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">Notifications</p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { color: string; label: string }> = {
    completed: { color: 'bg-emerald-500', label: '✓' },
    failed: { color: 'bg-red-500', label: '✗' },
    timeout: { color: 'bg-amber-500', label: '⏱' },
    max_iterations: { color: 'bg-gray-500', label: '∞' },
  };
  const { color, label } = config[status] || { color: 'bg-gray-500', label: '?' };
  return (
    <span className={`inline-flex items-center justify-center h-5 w-5 rounded-full ${color}/20 text-[10px]`} title={status}>
      {label}
    </span>
  );
}

function formatDuration(ms: number): string {
  if (!ms) return '—';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60000).toFixed(1)}m`;
}

function getTriggerIcon(id: string): string {
  if (id.includes('email')) return '📧';
  if (id.includes('calendar')) return '📅';
  if (id.includes('habit')) return '💪';
  if (id.includes('briefing') || id.includes('report')) return '☀️';
  if (id.includes('reply')) return '↩️';
  if (id.includes('proactive')) return '🤔';
  if (id.includes('weekly')) return '📊';
  return '⚙️';
}

function formatTriggerName(id: string): string {
  return id.replace('trigger_', '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function timeAgo(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}
