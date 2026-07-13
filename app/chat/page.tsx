'use client';

import { useAgentStream } from '@kernova/framework/react';
import { useState, useRef, useEffect } from 'react';

export default function ChatPage() {
  const { messages, send, isStreaming, streamingContent, abort, clear } = useAgentStream('assistant');
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, streamingContent]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;
    send(input.trim());
    setInput('');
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
              {isStreaming ? (
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Thinking...
                </span>
              ) : 'Your Personal AI'}
            </p>
          </div>
        </div>
        <button
          onClick={clear}
          className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--muted)]/50 transition-colors"
        >
          New chat
        </button>
      </header>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
          {/* Empty State */}
          {messages.length === 0 && !isStreaming && (
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center animate-fade-in">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mb-6 shadow-xl shadow-violet-500/20">
                <svg width="28" height="28" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
              </div>
              <h2 className="text-xl font-bold mb-2">Hey, I&apos;m Aura ✨</h2>
              <p className="text-[var(--muted-foreground)] max-w-md mb-8">
                I&apos;m your personal AI. I remember everything about you, manage your schedule, track your goals, and help you stay on top of life.
              </p>
              <div className="grid gap-2 sm:grid-cols-2 w-full max-w-lg">
                {[
                  'What\'s on my schedule today?',
                  'Help me plan my week',
                  'Remember my name is...',
                  'Set a reminder for tomorrow',
                  'How much did I spend this month?',
                  'I slept 7 hours last night',
                ].map((q) => (
                  <button
                    key={q}
                    onClick={() => send(q)}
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
              <div className={`flex-1 min-w-0 ${msg.role === 'user' ? '' : ''}`}>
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

          {/* Streaming */}
          {isStreaming && streamingContent && (
            <div className="flex gap-3 animate-fade-in">
              <div className="h-7 w-7 shrink-0 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mt-0.5">
                <svg width="10" height="10" viewBox="0 0 16 16" fill="none"><path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white"/></svg>
              </div>
              <div className="flex-1">
                <div className="rounded-2xl bg-[var(--muted)] px-4 py-3 text-sm leading-relaxed">
                  <p className="whitespace-pre-wrap break-words">{streamingContent}<span className="inline-block w-0.5 h-4 bg-violet-500 ml-0.5 animate-pulse rounded" /></p>
                </div>
              </div>
            </div>
          )}

          {/* Loading */}
          {isStreaming && !streamingContent && (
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
        <form onSubmit={handleSubmit} className="mx-auto max-w-3xl">
          <div className="relative">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Talk to Aura..."
              disabled={isStreaming}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--muted)]/50 px-4 py-3.5 pr-12 text-sm outline-none placeholder:text-[var(--muted-foreground)] focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10 transition-all disabled:opacity-50"
              autoFocus
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              {isStreaming ? (
                <button type="button" onClick={abort} className="h-8 w-8 rounded-lg bg-red-500 text-white flex items-center justify-center hover:bg-red-600 transition-colors">
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="3" width="10" height="10" rx="2"/></svg>
                </button>
              ) : (
                <button type="submit" disabled={!input.trim()} className="h-8 w-8 rounded-lg bg-violet-600 text-white flex items-center justify-center hover:bg-violet-500 disabled:opacity-20 transition-colors">
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M2 8H14M14 8L9 3M14 8L9 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
