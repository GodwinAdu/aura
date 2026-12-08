'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { ArrowLeftIcon, ActivityIcon, ChevronDownIcon } from '../components/icons';
import { Card, Badge, Skeleton, EmptyState, Progress } from '../components/ui';
import { ApprovalsList } from '../approval-card';

interface LoopTrace {
  id: string;
  goal: string;
  status: 'completed' | 'failed' | 'timeout' | 'max_iterations';
  iterations: number;
  toolsUsed: string[];
  duration: number;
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

  // Load all threads
  const { data: threadsData, isLoading: threadsLoading } = useQuery({
    queryKey: ['all-threads'],
    queryFn: async () => {
      const res = await fetch('/api/threads');
      return res.ok ? res.json() : { threads: [] };
    },
  });

  // Load notifications
  const { data: notifsData } = useQuery({
    queryKey: ['all-notifications'],
    queryFn: async () => {
      const res = await fetch('/api/notifications');
      return res.ok ? res.json() : { notifications: [] };
    },
  });

  // What Aura does on its own, and whether it's running
  const { data: autoData } = useQuery({
    queryKey: ['automations'],
    queryFn: async () => {
      const res = await fetch('/api/automations');
      return res.ok ? res.json() as Promise<AutomationsResponse> : null;
    },
    refetchInterval: 60000,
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

  const userThreads = threads.filter((t: any) => !t.id?.startsWith('trigger_'));
  const triggerThreads = threads.filter((t: any) => t.id?.startsWith('trigger_'));

  // Tool usage stats
  const toolUsageMap: Record<string, number> = {};
  traces.forEach((trace) => {
    (trace.toolsUsed || []).forEach((tool) => {
      toolUsageMap[tool] = (toolUsageMap[tool] || 0) + 1;
    });
  });
  const toolUsage = Object.entries(toolUsageMap).sort(([, a], [, b]) => b - a).slice(0, 8);
  const maxToolCount = toolUsage.length > 0 ? toolUsage[0][1] : 1;

  return (
    <div className="h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      {/* Header */}
      <header className="shrink-0 glass border-b border-[var(--border)]/50 px-4 py-4 sticky top-0 z-10">
        <div className="flex items-center justify-between">
          <Link href="/chat" className="flex items-center gap-2 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">
            <ArrowLeftIcon size={16} />
            <span>Chat</span>
          </Link>
          <div className="flex items-center gap-2">
            <ActivityIcon size={20} className="text-violet-400" />
            <div>
              <h1 className="text-lg font-bold">Activity</h1>
              <p className="text-[10px] text-[var(--muted-foreground)]">Loop traces & autonomous actions</p>
            </div>
          </div>
          <div className="w-16" />
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
        <div className="max-w-2xl mx-auto space-y-6">

          {/* Steps waiting for the user's OK */}
          <ApprovalsList />

          {/* What Aura does on its own */}
          {autoData && <AutomationsSection data={autoData} />}

          {/* Stats Overview */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard value={threads.length} label="Total threads" />
            <StatCard value={triggerThreads.length} label="Triggers run" />
            <StatCard value={traces.length} label="Loop traces" />
            <StatCard value={notifications.length} label="Notifications" />
          </div>

          {/* Loop Traces */}
          <section>
            <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3 flex items-center gap-2">
              <span>🔄</span>
              <span>Agent Loop Traces</span>
            </h2>
            {tracesLoading ? (
              <div className="space-y-2">
                {[1, 2, 3].map(i => (
                  <Card key={i} className="p-4">
                    <Skeleton className="h-4 w-2/3 mb-2" />
                    <Skeleton className="h-3 w-1/3" />
                  </Card>
                ))}
              </div>
            ) : traces.length === 0 ? (
              <Card className="p-6">
                <EmptyState
                  icon="🔄"
                  title="No loop traces yet"
                  description="When the agent executes multi-step reasoning loops, they'll appear here."
                />
              </Card>
            ) : (
              <div className="space-y-2">
                {traces.slice(0, 20).map((trace) => (
                  <Card key={trace.id} className="overflow-hidden">
                    <button
                      onClick={() => setExpandedTrace(expandedTrace === trace.id ? null : trace.id)}
                      className="w-full text-left p-4 hover:bg-[var(--muted)]/30 transition-colors"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <StatusBadge status={trace.status} />
                          <p className="text-sm font-medium truncate">{trace.goal}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 ml-3">
                          <span className="text-[10px] text-[var(--muted-foreground)]">{trace.iterations} iter</span>
                          <span className="text-[10px] text-[var(--muted-foreground)]">{formatDuration(trace.duration)}</span>
                          <ChevronDownIcon size={14} className={`text-[var(--muted-foreground)] transition-transform ${expandedTrace === trace.id ? 'rotate-180' : ''}`} />
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {trace.toolsUsed?.slice(0, 4).map((tool) => (
                          <Badge key={tool} variant="info">{tool}</Badge>
                        ))}
                        {(trace.toolsUsed?.length || 0) > 4 && (
                          <span className="text-[10px] text-[var(--muted-foreground)]">+{trace.toolsUsed.length - 4} more</span>
                        )}
                        <span className="text-[10px] text-[var(--muted-foreground)] ml-auto">{timeAgo(trace.startedAt)}</span>
                      </div>
                    </button>

                    {expandedTrace === trace.id && trace.steps && (
                      <div className="border-t border-[var(--border)] px-4 py-3 space-y-3 bg-[var(--muted)]/10 animate-slide-down">
                        {trace.steps.map((step, idx) => (
                          <div key={idx} className="border border-[var(--border)] rounded-xl p-3 text-xs space-y-2 bg-[var(--background)]">
                            <div className="flex items-center gap-2">
                              <Badge variant="default">#{idx + 1}</Badge>
                              <span className="text-violet-400 font-semibold">{step.action}</span>
                            </div>
                            {step.thought && (
                              <p className="text-[var(--muted-foreground)]">
                                <span className="font-medium text-[var(--foreground)]">Think:</span> {step.thought}
                              </p>
                            )}
                            {step.result && (
                              <p className="text-[var(--muted-foreground)]">
                                <span className="font-medium text-emerald-400">Result:</span> {step.result}
                              </p>
                            )}
                            {step.evaluation && (
                              <p className="text-[var(--muted-foreground)]">
                                <span className="font-medium text-amber-400">Eval:</span> {step.evaluation}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Tool Usage Chart */}
          {toolUsage.length > 0 && (
            <section>
              <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3 flex items-center gap-2">
                <span>🛠️</span>
                <span>Tool Usage</span>
              </h2>
              <Card className="p-4 space-y-3">
                {toolUsage.map(([tool, count]) => (
                  <div key={tool} className="flex items-center gap-3">
                    <span className="text-xs text-[var(--muted-foreground)] w-28 truncate shrink-0">{tool}</span>
                    <Progress value={count} max={maxToolCount} className="flex-1" />
                    <span className="text-[10px] text-[var(--muted-foreground)] w-6 text-right">{count}</span>
                  </div>
                ))}
              </Card>
            </section>
          )}

          {/* Autonomous Actions */}
          <section>
            <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3 flex items-center gap-2">
              <span>⚡</span>
              <span>Autonomous Actions</span>
            </h2>
            {triggerThreads.length === 0 && notifications.length === 0 ? (
              <Card className="p-6">
                <EmptyState
                  icon="⚡"
                  title="No autonomous actions yet"
                  description="Triggers will fire on schedule and show here."
                />
              </Card>
            ) : (
              <div className="space-y-2">
                {triggerThreads.map((thread: any) => (
                  <Card key={thread.id} className="p-4" hover>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span className="text-lg">{getTriggerIcon(thread.id)}</span>
                        <div>
                          <p className="text-sm font-medium">{formatTriggerName(thread.id)}</p>
                          <p className="text-[10px] text-[var(--muted-foreground)]">{thread.messageCount || 0} executions</p>
                        </div>
                      </div>
                      <span className="text-[10px] text-[var(--muted-foreground)]">{thread.updatedAt ? timeAgo(thread.updatedAt) : ''}</span>
                    </div>
                  </Card>
                ))}

                {notifications.slice(0, 5).map((n: any) => (
                  <Card key={n.id} className="p-4" hover>
                    <div className="flex items-start gap-3">
                      <span className="text-lg mt-0.5">{n.priority === 'urgent' ? '🚨' : n.priority === 'high' ? '⚠️' : '🔔'}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{n.title}</p>
                        <p className="text-xs text-[var(--muted-foreground)] line-clamp-2">{n.body}</p>
                      </div>
                      <span className="text-[10px] text-[var(--muted-foreground)] shrink-0">{timeAgo(n.createdAt)}</span>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Conversations */}
          <section>
            <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3 flex items-center gap-2">
              <span>💬</span>
              <span>Conversations</span>
            </h2>
            {threadsLoading ? (
              <div className="space-y-2">
                {[1, 2].map(i => (
                  <Card key={i} className="p-4">
                    <Skeleton className="h-4 w-2/3 mb-2" />
                    <Skeleton className="h-3 w-1/3" />
                  </Card>
                ))}
              </div>
            ) : userThreads.length === 0 ? (
              <Card className="p-6">
                <EmptyState
                  icon="💬"
                  title="No conversations yet"
                  description="Start chatting with Aura!"
                />
              </Card>
            ) : (
              <div className="space-y-2">
                {userThreads.map((thread: any) => (
                  <Link key={thread.id} href="/chat">
                    <Card className="p-4" hover>
                      <div className="flex items-center justify-between">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{thread.title || 'Chat'}</p>
                          {thread.lastMessage && (
                            <p className="text-xs text-[var(--muted-foreground)] truncate mt-0.5">{thread.lastMessage}</p>
                          )}
                        </div>
                        <div className="shrink-0 ml-3 text-right">
                          <p className="text-[10px] text-[var(--muted-foreground)]">{thread.messageCount || 0} msgs</p>
                          <p className="text-[10px] text-[var(--muted-foreground)]">{thread.updatedAt ? timeAgo(thread.updatedAt) : ''}</p>
                        </div>
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

// ─── Sub Components ────────────────────────────────────

interface Automation {
  trigger: string;
  label: string;
  about: string;
  icon: string;
  schedule: string;
  status: 'on' | 'paused' | 'off';
  note?: string;
  next?: string;
  lastRunAt?: string | null;
  lastRunDay?: string | null;
  lastCheckAt?: string | null;
  conditional: boolean;
}

interface AutomationsResponse {
  engineRunning: boolean;
  checkingSince: string | null;
  automations: Automation[];
}

function AutomationsSection({ data }: { data: AutomationsResponse }) {
  const on = data.automations.filter(a => a.status === 'on').length;
  return (
    <section>
      <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3 flex items-center gap-2">
        <span>⚡</span>
        <span>What Aura does on its own</span>
      </h2>

      <Card className="p-3 mb-2 flex items-start gap-2.5">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${data.engineRunning ? 'bg-emerald-500' : 'bg-red-500'}`} />
        <p className="text-[13px] leading-relaxed">
          {data.engineRunning ? (
            <>Aura is running{data.checkingSince && <> (checking since {new Date(data.checkingSince).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})</>}. {on > 0 ? `${on} automation${on === 1 ? '' : 's'} below run by themselves.` : ''}</>
          ) : (
            <>Aura isn&apos;t running, so nothing happens on its own. Start it with <code className="text-[12px]">npm run dev</code>, or host it so it keeps working while this computer is off.</>
          )}
        </p>
      </Card>

      {data.automations.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)] px-1">The list appears a minute after Aura starts.</p>
      ) : (
        <div className="space-y-1.5">
          {data.automations.map(a => (
            <Card key={a.trigger} className={`p-3 ${a.status === 'off' ? 'opacity-60' : ''}`}>
              <div className="flex items-start gap-2.5">
                <span className="text-base leading-none mt-0.5">{a.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium truncate">{a.label}</p>
                    {a.status !== 'on' && <Badge variant={a.status === 'paused' ? 'warning' : 'default'}>{a.status === 'paused' ? 'Paused' : 'Off'}</Badge>}
                  </div>
                  <p className="text-[11px] text-[var(--muted-foreground)]">{a.schedule}</p>
                  {a.note && <p className={`text-[11px] ${a.status === 'on' ? 'text-[var(--muted-foreground)]' : 'text-amber-500'}`}>{a.note}</p>}
                </div>
                <div className="text-right shrink-0 text-[10px] text-[var(--muted-foreground)] leading-relaxed">
                  {a.status === 'on' && a.next && <p>{a.next}</p>}
                  <p>{a.lastRunAt ? `Ran ${timeAgo(a.lastRunAt)}` : a.lastRunDay ? `Ran ${a.lastRunDay === new Date().toLocaleDateString('en-CA') ? 'today' : a.lastRunDay}` : 'Not run yet'}</p>
                  {a.lastCheckAt && a.conditional && <p>Checked {timeAgo(a.lastCheckAt)}</p>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

function StatCard({ value, label }: { value: number; label: string }) {
  return (
    <Card className="p-4 text-center">
      <p className="text-2xl font-bold gradient-text">{value}</p>
      <p className="text-[10px] text-[var(--muted-foreground)]">{label}</p>
    </Card>
  );
}

function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { variant: 'success' | 'error' | 'warning' | 'default'; label: string }> = {
    completed: { variant: 'success', label: '✓' },
    failed: { variant: 'error', label: '✗' },
    timeout: { variant: 'warning', label: '⏱' },
    max_iterations: { variant: 'default', label: '∞' },
  };
  const { variant, label } = config[status] || { variant: 'default', label: '?' };
  return <Badge variant={variant}>{label}</Badge>;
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
