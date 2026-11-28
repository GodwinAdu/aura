'use client';

import { useEffect, useState } from 'react';
import { Card, Button, Badge, Skeleton } from './components/ui';
import { SendIcon, CheckIcon } from './components/icons';

interface Draft {
  id: string;
  to: string;
  fromName: string;
  subject: string;
  body: string;
  snippet?: string;
  status: 'pending' | 'sent' | 'dismissed';
}

export function DraftCard({ id }: { id: string }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`/api/drafts/${encodeURIComponent(id)}`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(d => { setDraft(d.draft); setText(d.draft.body); })
      .catch(() => setMissing(true));
  }, [id]);

  const act = async (action: 'send' | 'dismiss') => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/drafts/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(action === 'send' && { body: text }) }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.draft) setDraft(data.draft);
      if (!res.ok) setError(data.error || 'Something went wrong.');
      else setEditing(false);
    } catch {
      setError('Cannot reach Aura.');
    } finally {
      setBusy(false);
    }
  };

  if (missing) return null;
  if (!draft) return <Skeleton className="mt-3 h-28 rounded-2xl" />;

  return (
    <Card variant="gradient" className="mt-3 p-4 animate-scale-in">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg">✉️</span>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">Reply to {draft.fromName}</p>
            <p className="text-[10px] text-[var(--muted-foreground)] truncate">{draft.subject}</p>
          </div>
        </div>
        {draft.status === 'sent' && (
          <Badge variant="success" className="shrink-0">
            <CheckIcon size={10} /> Sent
          </Badge>
        )}
        {draft.status === 'dismissed' && (
          <Badge variant="default" className="shrink-0">Dismissed</Badge>
        )}
      </div>

      {/* To line */}
      <p className="text-[11px] text-[var(--muted-foreground)] mb-2">To: {draft.to}</p>

      {/* Content */}
      {editing ? (
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          rows={Math.min(10, Math.max(3, text.split('\n').length + 1))}
          className="
            w-full rounded-xl border border-[var(--border)]
            bg-[var(--muted)]/30 p-3 text-sm leading-relaxed
            outline-none focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10
            resize-none
          "
        />
      ) : (
        <div className="rounded-xl bg-[var(--muted)]/30 p-3">
          <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
            {draft.status === 'pending' ? text : draft.body}
          </p>
        </div>
      )}

      {/* Error */}
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-500 bg-red-500/10 rounded-lg p-2">
          {error}
        </p>
      )}

      {/* Actions */}
      {draft.status === 'pending' && (
        <div className="flex items-center gap-2 mt-3">
          <Button
            onClick={() => act('send')}
            disabled={busy || !text.trim()}
            loading={busy}
            size="sm"
            icon={<SendIcon size={12} />}
          >
            Send
          </Button>
          <Button
            onClick={() => setEditing(e => !e)}
            disabled={busy}
            variant="secondary"
            size="sm"
          >
            {editing ? 'Done' : 'Edit'}
          </Button>
          <button
            onClick={() => act('dismiss')}
            disabled={busy}
            className="px-3 py-1.5 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors ml-auto"
          >
            Dismiss
          </button>
        </div>
      )}
    </Card>
  );
}
