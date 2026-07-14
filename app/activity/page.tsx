'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

export default function ActivityPage() {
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

  const threads = threadsData?.threads || [];
  const notifications = notifsData?.notifications || [];

  // Separate user conversations from trigger activity
  const userThreads = threads.filter((t: any) => !t.id?.startsWith('trigger_'));
  const triggerThreads = threads.filter((t: any) => t.id?.startsWith('trigger_'));

  return (
    <div className="h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <header className="shrink-0 border-b border-[var(--border)] px-4 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Activity 📜</h1>
          <p className="text-[11px] text-[var(--muted-foreground)]">What Aura did autonomously + your conversations</p>
        </div>
        <Link href="/chat" className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-3 py-1.5 rounded-lg border border-[var(--border)]">← Chat</Link>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-2xl mx-auto space-y-6">

          {/* Autonomous Actions */}
          <section>
            <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Autonomous Actions</h2>
            {triggerThreads.length === 0 && notifications.length === 0 ? (
              <div className="border border-dashed border-[var(--border)] rounded-xl p-6 text-center">
                <p className="text-sm text-[var(--muted-foreground)]">No autonomous actions yet. Triggers will fire on schedule and show here.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {/* Show trigger threads */}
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

                {/* Show recent notifications */}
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
            <div className="grid grid-cols-3 gap-3">
              <div className="border border-[var(--border)] rounded-lg p-3 text-center">
                <p className="text-xl font-bold">{threads.length}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">Total threads</p>
              </div>
              <div className="border border-[var(--border)] rounded-lg p-3 text-center">
                <p className="text-xl font-bold">{triggerThreads.length}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">Triggers run</p>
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
