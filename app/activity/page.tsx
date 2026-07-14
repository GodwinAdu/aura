'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

export default function ActivityPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['activity-log'],
    queryFn: async () => {
      const res = await fetch('/api/threads');
      return res.ok ? res.json() : { threads: [] };
    },
  });

  const threads = data?.threads || [];

  return (
    <div className="h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <header className="shrink-0 border-b border-[var(--border)] px-4 py-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">Activity 📜</h1>
          <p className="text-[11px] text-[var(--muted-foreground)]">Conversation history & autonomous actions</p>
        </div>
        <Link href="/chat" className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-3 py-1.5 rounded-lg border border-[var(--border)]">
          ← Chat
        </Link>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="max-w-2xl mx-auto space-y-2">
          {isLoading && (
            <div className="flex justify-center py-12">
              <div className="h-5 w-5 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {!isLoading && threads.length === 0 && (
            <div className="text-center py-12">
              <p className="text-3xl mb-3">📜</p>
              <p className="font-medium">No activity yet</p>
              <p className="text-sm text-[var(--muted-foreground)] mt-1">Your conversations and Aura&apos;s autonomous actions will appear here.</p>
            </div>
          )}

          {threads.map((thread: any) => (
            <Link key={thread.id} href="/chat" className="block border border-[var(--border)] rounded-lg p-3 hover:bg-[var(--muted)]/30 transition-colors">
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{thread.title || 'Conversation'}</p>
                  {thread.lastMessage && (
                    <p className="text-xs text-[var(--muted-foreground)] truncate mt-0.5">{thread.lastMessage}</p>
                  )}
                </div>
                <div className="shrink-0 ml-3 text-right">
                  <p className="text-[10px] text-[var(--muted-foreground)]">
                    {thread.messageCount || 0} msgs
                  </p>
                  <p className="text-[10px] text-[var(--muted-foreground)]">
                    {thread.updatedAt ? timeAgo(thread.updatedAt) : ''}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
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
