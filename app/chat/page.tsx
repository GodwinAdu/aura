'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const THREAD_ID = 'main-chat';

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load history on mount
  useEffect(() => {
    fetch(`/api/threads/${THREAD_ID}/messages?limit=50`)
      .then(r => r.ok ? r.json() : { messages: [] })
      .then(data => {
        if (data.messages?.length) {
          setMessages(data.messages.map((m: any) => ({ id: m.id, role: m.role, content: m.content })));
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || isLoading) return;
    const userMsg: Message = { id: `u_${Date.now()}`, role: 'user', content: input.trim() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/agents/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: userMsg.content, threadId: THREAD_ID }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: data.content || '' }]);
      } else {
        setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: 'Something went wrong. Is the server running?' }]);
      }
    } catch {
      setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: 'Cannot reach server. Run `kernova dev`.' }]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  }, [input, isLoading]);

  const clearChat = async () => {
    await fetch(`/api/threads/${THREAD_ID}`, { method: 'DELETE' }).catch(() => {});
    setMessages([]);
  };

  return (
    <div className="flex h-[100dvh] bg-[var(--background)] text-[var(--foreground)] pb-14 md:pb-0">
      {/* Sidebar */}
      <aside className="hidden md:flex w-64 flex-col border-r border-[var(--border)]">
        {/* Logo */}
        <div className="p-4 border-b border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
            </div>
            <span className="font-bold text-sm">Aura</span>
          </div>
        </div>

        {/* New Chat */}
        <div className="p-3">
          <button onClick={clearChat} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)]/50 transition-colors">
            <span>+</span> New conversation
          </button>
        </div>

        {/* Chat History Placeholder */}
        <div className="flex-1 overflow-y-auto px-3">
          {messages.length > 0 && (
            <div className="py-1">
              <p className="text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wider px-2 mb-1">Current</p>
              <div className="px-2 py-2 rounded-lg bg-violet-500/10 text-sm truncate text-violet-300">
                {messages[0]?.content.slice(0, 40)}...
              </div>
            </div>
          )}
        </div>

        {/* Settings Link */}
        <div className="p-3 border-t border-[var(--border)]">
          <Link href="/settings" className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50 transition-colors">
            <span>⚙️</span> Settings
          </Link>
        </div>
      </aside>

      {/* Chat Area */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Header */}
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
          <div className="flex items-center gap-2">
            <button onClick={clearChat} className="md:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50 transition-colors">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 3V13M3 8H13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
              New
            </button>
          </div>
        </header>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
            {loaded && messages.length === 0 && (
              <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
                <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mb-6 shadow-xl shadow-violet-500/20">
                  <svg width="28" height="28" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
                </div>
                <h2 className="text-xl font-bold mb-2">Hey, I&apos;m Aura ✨</h2>
                <p className="text-[var(--muted-foreground)] max-w-md mb-8">
                  Your autonomous personal AI. I remember everything, manage your life, and act on your behalf. Tell me about yourself to get started.
                </p>
                <div className="grid gap-2 sm:grid-cols-2 w-full max-w-lg">
                  {['My name is...', 'What\'s the weather?', 'Set a goal for me', 'I spent $30 on lunch', 'Remind me tomorrow at 9am', 'Help me plan my week'].map((q) => (
                    <button key={q} onClick={() => { setInput(q); inputRef.current?.focus(); }} className="rounded-xl border border-[var(--border)] px-4 py-3 text-sm text-left hover:bg-[var(--muted)]/50 hover:border-violet-500/30 transition-all">
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className="flex gap-3">
                {msg.role === 'assistant' ? (
                  <div className="h-7 w-7 shrink-0 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mt-0.5">
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
                  </div>
                ) : (
                  <div className="h-7 w-7 shrink-0 rounded-full bg-gradient-to-br from-orange-400 to-pink-500 flex items-center justify-center text-white text-[10px] font-bold mt-0.5">U</div>
                )}
                <div className="flex-1 min-w-0">
                  <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${msg.role === 'user' ? 'bg-violet-600 text-white ml-8' : 'bg-[var(--muted)]'}`}>
                    <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                  </div>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-3">
                <div className="h-7 w-7 shrink-0 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mt-0.5">
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
                </div>
                <div className="rounded-2xl bg-[var(--muted)] px-4 py-3">
                  <div className="flex gap-1">
                    <span className="h-2 w-2 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{animationDelay:'0ms'}}/>
                    <span className="h-2 w-2 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{animationDelay:'150ms'}}/>
                    <span className="h-2 w-2 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{animationDelay:'300ms'}}/>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Input */}
        <div className="border-t border-[var(--border)] p-4">
          <div className="mx-auto max-w-3xl relative">
            <input ref={inputRef} type="text" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }} placeholder="Talk to Aura..." disabled={isLoading} className="w-full rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-4 py-3.5 pr-12 text-sm outline-none placeholder:text-[var(--muted-foreground)] focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10 disabled:opacity-50" autoFocus />
            <button onClick={sendMessage} disabled={!input.trim() || isLoading} className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg bg-violet-600 text-white flex items-center justify-center hover:bg-violet-500 disabled:opacity-20">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M2 8H14M14 8L9 3M14 8L9 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
