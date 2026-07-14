'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp?: string;
}

const THREAD_ID = 'main-chat'; // Single thread for now — could support multiple later

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load conversation history from server on mount
  useEffect(() => {
    async function loadHistory() {
      try {
        const res = await fetch(`/api/threads/${THREAD_ID}/messages?limit=50`);
        if (res.ok) {
          const data = await res.json();
          if (data.messages?.length > 0) {
            setMessages(data.messages.map((m: any) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              timestamp: m.timestamp,
            })));
          }
        }
      } catch {
        // Server might not be running yet — that's fine
      } finally {
        setLoaded(true);
      }
    }
    loadHistory();
  }, []);

  // Auto-scroll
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
      // Send to agent — server handles conversation history automatically
      const response = await fetch('/api/agents/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input: userMsg.content,
          threadId: THREAD_ID,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const assistantMsg: Message = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: data.content || 'I\'m here. How can I help?',
        };
        setMessages(prev => [...prev, assistantMsg]);
      } else {
        setMessages(prev => [...prev, {
          id: `a_${Date.now()}`,
          role: 'assistant',
          content: 'Sorry, something went wrong. Make sure the server is running.',
        }]);
      }
    } catch {
      setMessages(prev => [...prev, {
        id: `a_${Date.now()}`,
        role: 'assistant',
        content: 'Cannot reach the server. Run `kernova dev` to start.',
      }]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  }, [input, isLoading]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const clearChat = async () => {
    try {
      await fetch(`/api/threads/${THREAD_ID}`, { method: 'DELETE' });
    } catch { /* OK if fails */ }
    setMessages([]);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-[var(--border)] px-6 py-3">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
          </div>
          <div>
            <h1 className="text-sm font-semibold">Aura</h1>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              {isLoading ? (
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Thinking...
                </span>
              ) : 'Your Personal AI • Memory persists'}
            </p>
          </div>
        </div>
        <button
          onClick={clearChat}
          className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)]/50 transition-colors"
        >
          New chat
        </button>
      </header>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
          {/* Empty State */}
          {loaded && messages.length === 0 && (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center animate-fade-in">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mb-6 shadow-xl shadow-violet-500/20">
                <svg width="28" height="28" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
              </div>
              <h2 className="text-xl font-bold mb-2">Hey, I&apos;m Aura ✨</h2>
              <p className="text-[var(--muted-foreground)] max-w-md mb-8">
                I remember everything about you across conversations. Tell me your name, your goals, your preferences — I won&apos;t forget.
              </p>
              <div className="grid gap-2 sm:grid-cols-2 w-full max-w-lg">
                {[
                  'My name is...',
                  'What\'s the weather in London?',
                  'Set a goal to exercise daily',
                  'I spent $50 on groceries',
                  'Remind me to call the doctor',
                  'Help me plan my week',
                ].map((q) => (
                  <button
                    key={q}
                    onClick={() => { setInput(q); inputRef.current?.focus(); }}
                    className="rounded-xl border border-[var(--border)] px-4 py-3 text-sm text-left hover:bg-[var(--muted)]/50 hover:border-violet-500/30 transition-all"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Messages */}
          {messages.map((msg) => (
            <div key={msg.id} className="flex gap-3 animate-fade-in">
              {msg.role === 'assistant' ? (
                <div className="h-7 w-7 shrink-0 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mt-0.5">
                  <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
                </div>
              ) : (
                <div className="h-7 w-7 shrink-0 rounded-full bg-gradient-to-br from-orange-400 to-pink-500 flex items-center justify-center text-white text-[10px] font-bold mt-0.5">U</div>
              )}
              <div className="flex-1 min-w-0">
                <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-violet-600 text-white ml-8'
                    : 'bg-[var(--muted)]'
                }`}>
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
              </div>
            </div>
          ))}

          {/* Loading */}
          {isLoading && (
            <div className="flex gap-3 animate-fade-in">
              <div className="h-7 w-7 shrink-0 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mt-0.5">
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
              </div>
              <div className="rounded-2xl bg-[var(--muted)] px-4 py-3">
                <div className="flex gap-1">
                  <span className="h-2 w-2 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="h-2 w-2 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="h-2 w-2 rounded-full bg-[var(--muted-foreground)]/50 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Input */}
      <div className="border-t border-[var(--border)] p-4">
        <div className="mx-auto max-w-3xl relative">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Talk to Aura..."
            disabled={isLoading}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-4 py-3.5 pr-12 text-sm outline-none placeholder:text-[var(--muted-foreground)] focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10 transition-all disabled:opacity-50"
            autoFocus
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || isLoading}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg bg-violet-600 text-white flex items-center justify-center hover:bg-violet-500 disabled:opacity-20 transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M2 8H14M14 8L9 3M14 8L9 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          </button>
        </div>
        <p className="text-center text-[10px] text-[var(--muted-foreground)] mt-2">
          Conversations persist across page refreshes • Powered by Kernova
        </p>
      </div>
    </div>
  );
}
