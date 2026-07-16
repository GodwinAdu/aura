'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PushPrompt } from '../push-prompt';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface Thread {
  id: string;
  title: string;
  messageCount: number;
  updatedAt: string;
}

export default function ChatPage() {
  const [currentThread, setCurrentThread] = useState('main-chat');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [loaded, setLoaded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load threads list
  const { data: threadsData, refetch: refetchThreads } = useQuery({
    queryKey: ['threads'],
    queryFn: async () => {
      const res = await fetch('/api/threads');
      return res.ok ? res.json() : { threads: [] };
    },
    refetchInterval: 30000,
  });

  // Poll for notifications (from autonomous triggers)
  const { data: notifData, refetch: refetchNotifs } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await fetch('/api/notifications');
      return res.ok ? res.json() : { notifications: [], unreadCount: 0 };
    },
    refetchInterval: 15000, // Check every 15 seconds
  });

  const notifications = notifData?.notifications || [];
  const unreadCount = notifData?.unreadCount || 0;

  const dismissNotifications = async () => {
    await fetch('/api/notifications', { method: 'DELETE' });
    refetchNotifs();
  };

  // Load messages for current thread
  useEffect(() => {
    setLoaded(false);
    fetch(`/api/threads/${currentThread}/messages?limit=50`)
      .then(r => r.ok ? r.json() : { messages: [] })
      .then(async (data) => {
        const msgs = (data.messages || []).map((m: any) => ({ id: m.id, role: m.role, content: m.content }));
        setMessages(msgs);

        // AUTO-GREETING: If brand new (no messages anywhere), trigger onboarding
        if (msgs.length === 0 && currentThread === 'main-chat') {
          const threadsRes = await fetch('/api/threads').then(r => r.ok ? r.json() : { threads: [] }).catch(() => ({ threads: [] }));
          if (!threadsRes.threads || threadsRes.threads.length === 0) {
            // Fresh user — trigger onboarding (hidden from UI)
            setIsLoading(true);
            try {
              const res = await fetch('/api/agents/assistant', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  input: 'hi',
                  threadId: currentThread,
                }),
              });
              if (res.ok) {
                const d = await res.json();
                // Only show the assistant's greeting (not the hidden prompt)
                setMessages([{ id: `a_${Date.now()}`, role: 'assistant', content: d.content }]);
              }
            } catch {}
            setIsLoading(false);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [currentThread]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, streamingContent]);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || isLoading) return;
    const userMsg: Message = { id: `u_${Date.now()}`, role: 'user', content: input.trim() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);
    setStreamingContent('');

    try {
      // Try streaming first
      const res = await fetch('/api/agents/assistant/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
        body: JSON.stringify({ input: userMsg.content, threadId: currentThread }),
      });

      if (res.ok && res.headers.get('content-type')?.includes('text/event-stream')) {
        // Stream SSE
        const reader = res.body?.getReader();
        const decoder = new TextDecoder();
        let fullContent = '';

        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            for (const line of chunk.split('\n')) {
              if (line.startsWith('data: ')) {
                const data = line.slice(6);
                if (data === '[DONE]') continue;
                try {
                  const parsed = JSON.parse(data);
                  const token = parsed.choices?.[0]?.delta?.content || '';
                  if (token) {
                    fullContent += token;
                    setStreamingContent(fullContent);
                  }
                } catch {}
              }
            }
          }
        }

        if (fullContent) {
          setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: fullContent }]);
        }
        setStreamingContent('');
        refetchThreads();
      } else {
        // Fallback to regular response
        const data = res.ok ? await res.json() : null;
        if (data?.content) {
          setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: data.content }]);
        } else {
          // Try non-streaming endpoint
          const fallback = await fetch('/api/agents/assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ input: userMsg.content, threadId: currentThread }),
          });
          if (fallback.ok) {
            const fb = await fallback.json();
            setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: fb.content || '' }]);
          }
        }
        refetchThreads();
      }
    } catch {
      setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: 'Cannot reach server. Run `kernova dev`.' }]);
    } finally {
      setIsLoading(false);
      setStreamingContent('');
      inputRef.current?.focus();
    }
  }, [input, isLoading, currentThread, refetchThreads]);

  const newChat = () => {
    const id = `chat_${Date.now()}`;
    setCurrentThread(id);
    setMessages([]);
    fetch('/api/threads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'New Chat' }) }).then(() => refetchThreads());
  };

  const threads: Thread[] = threadsData?.threads || [];

  return (
    <div className="flex h-[100dvh] bg-[var(--background)] text-[var(--foreground)] pb-14 md:pb-0">
      {/* Sidebar — conversation history */}
      <aside className="hidden md:flex w-64 flex-col border-r border-[var(--border)]">
        <div className="p-4 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
            </div>
            <span className="font-bold text-sm">Aura</span>
          </div>
          <button onClick={newChat} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)]/50 transition-colors">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
            New conversation
          </button>
        </div>

        {/* Thread list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {threads.map((thread) => (
            <button
              key={thread.id}
              onClick={() => setCurrentThread(thread.id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-sm truncate transition-colors ${
                currentThread === thread.id ? 'bg-violet-500/10 text-violet-300' : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50'
              }`}
            >
              {thread.title || 'Chat'}
            </button>
          ))}
          {threads.length === 0 && (
            <p className="text-xs text-[var(--muted-foreground)] text-center py-4">No conversations yet</p>
          )}
        </div>

        {/* Sidebar footer nav */}
        <div className="p-2 border-t border-[var(--border)] space-y-0.5">
          <Link href="/memory" className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50 transition-colors">
            <span>🧠</span> Memory
          </Link>
          <Link href="/activity" className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50 transition-colors">
            <span>📜</span> Activity
          </Link>
          <Link href="/settings" className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50 transition-colors">
            <span>⚙️</span> Settings
          </Link>
        </div>
      </aside>

      {/* Chat Area */}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between border-b border-[var(--border)] px-4 md:px-6 py-3">
          <div className="flex items-center gap-3">
            <div className="md:hidden h-8 w-8 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
            </div>
            <div>
              <h1 className="text-sm font-semibold">Aura</h1>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                {isLoading ? <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"/>Thinking...</span> : 'Autonomous Personal AI'}
              </p>
            </div>
          </div>
          <button onClick={newChat} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50 transition-colors">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
            New
          </button>
        </header>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
            {/* Notification Banner */}
            {notifications.length > 0 && (
              <div className="border border-violet-500/30 rounded-xl p-4 bg-violet-500/5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-violet-400">🔔 {unreadCount} notification{unreadCount > 1 ? 's' : ''} from Aura</p>
                  <button onClick={dismissNotifications} className="text-[10px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Dismiss all</button>
                </div>
                {notifications.slice(0, 3).map((n: any) => (
                  <div key={n.id} className="flex items-start gap-2 p-2 rounded-lg bg-[var(--background)]/50">
                    <span className="text-sm">{n.priority === 'urgent' ? '🚨' : n.priority === 'high' ? '⚠️' : '📋'}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium">{n.title}</p>
                      <p className="text-[10px] text-[var(--muted-foreground)] truncate">{n.body}</p>
                    </div>
                    <span className="text-[9px] text-[var(--muted-foreground)] shrink-0">{timeAgo(n.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
            {loaded && messages.length === 0 && (
              <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
                <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mb-5 shadow-lg shadow-violet-500/20">
                  <svg width="24" height="24" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
                </div>
                <h2 className="text-lg font-bold mb-1">Hey, I&apos;m Aura ✨</h2>
                <p className="text-sm text-[var(--muted-foreground)] max-w-md mb-6">
                  Your autonomous personal AI. I remember everything, act on your behalf, and learn your preferences over time.
                </p>
                <div className="grid gap-2 sm:grid-cols-2 w-full max-w-md">
                  {['My name is...', 'What\'s the weather?', 'Help me plan my week', 'Remind me tomorrow at 9am'].map((q) => (
                    <button key={q} onClick={() => { setInput(q); inputRef.current?.focus(); }} className="rounded-lg border border-[var(--border)] px-3 py-2.5 text-sm text-left hover:bg-[var(--muted)]/50 hover:border-violet-500/30 transition-all">
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className="flex gap-3">
                {msg.role === 'assistant' ? (
                  <div className="h-6 w-6 shrink-0 rounded-md bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mt-1">
                    <svg width="9" height="9" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
                  </div>
                ) : (
                  <div className="h-6 w-6 shrink-0 rounded-full bg-gradient-to-br from-orange-400 to-pink-500 flex items-center justify-center text-white text-[9px] font-bold mt-1">U</div>
                )}
                <div className={`flex-1 min-w-0 ${msg.role === 'user' ? 'ml-6' : ''}`}>
                  <div className={`rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${msg.role === 'user' ? 'bg-violet-600 text-white' : 'bg-[var(--muted)]'}`}>
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                  </div>
                </div>
              </div>
            ))}

            {isLoading && streamingContent && (
              <div className="flex gap-3">
                <div className="h-6 w-6 shrink-0 rounded-md bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mt-1">
                  <svg width="9" height="9" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
                </div>
                <div className="flex-1">
                  <div className="rounded-xl bg-[var(--muted)] px-3.5 py-2.5 text-[13px] leading-relaxed">
                    <p className="whitespace-pre-wrap break-words">{streamingContent}<span className="inline-block w-0.5 h-4 bg-violet-500 ml-0.5 animate-pulse rounded" /></p>
                  </div>
                </div>
              </div>
            )}

            {isLoading && !streamingContent && (
              <div className="flex gap-3">
                <div className="h-6 w-6 shrink-0 rounded-md bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mt-1">
                  <svg width="9" height="9" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
                </div>
                <div className="rounded-xl bg-[var(--muted)] px-3.5 py-2.5">
                  <div className="flex gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{animationDelay:'0ms'}}/><span className="h-1.5 w-1.5 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{animationDelay:'150ms'}}/><span className="h-1.5 w-1.5 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{animationDelay:'300ms'}}/></div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Input */}
        <div className="border-t border-[var(--border)] p-3 md:p-4">
          <div className="mx-auto max-w-3xl relative">
            <input ref={inputRef} type="text" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }}} placeholder="Talk to Aura..." disabled={isLoading} className="w-full rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-4 py-3 pr-11 text-sm outline-none placeholder:text-[var(--muted-foreground)] focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10 disabled:opacity-50" autoFocus />
            <button onClick={sendMessage} disabled={!input.trim() || isLoading} className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 rounded-lg bg-violet-600 text-white flex items-center justify-center hover:bg-violet-500 disabled:opacity-20">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none"><path d="M2 8H14M14 8L9 3M14 8L9 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
          </div>
        </div>

        <PushPrompt />
      </main>
    </div>
  );
}

function timeAgo(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}
