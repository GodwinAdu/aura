'use client';

import { useEffect, useState } from 'react';
import { Card, Button, Badge, Skeleton } from './components/ui';
import { CheckIcon } from './components/icons';

export interface ApprovalView {
  id: string;
  summary: string;
  reason: string;
  source: string;
  status: 'pending' | 'approved' | 'skipped' | 'failed' | 'expired';
  createdAt: string;
  result?: string;
}

const STATUS_BADGE: Record<Exclude<ApprovalView['status'], 'pending'>, { label: string; variant: 'success' | 'default' | 'error' }> = {
  approved: { label: 'Done', variant: 'success' },
  skipped: { label: 'Skipped', variant: 'default' },
  failed: { label: "Didn't work", variant: 'error' },
  expired: { label: 'Expired', variant: 'default' },
};

/** "email-triage" → "Email triage" */
function sourceName(source: string): string {
  const words = source.replace(/[-_]/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : 'Aura';
}

/**
 * A step Aura wanted to take on its own that waits for the user's OK. Shown under Aura's message
 * (by id) or in a list (with the record already loaded).
 */
export function ApprovalCard({ id, initial, onDecided }: { id: string; initial?: ApprovalView; onDecided?: (a: ApprovalView) => void }) {
  const [approval, setApproval] = useState<ApprovalView | null>(initial ?? null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState<'approve' | 'skip' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initial) return;
    fetch(`/api/approvals/${encodeURIComponent(id)}`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(d => setApproval(d.approval))
      .catch(() => setMissing(true));
  }, [id, initial]);

  const act = async (action: 'approve' | 'skip') => {
    setBusy(action);
    setError('');
    try {
      const res = await fetch(`/api/approvals/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.approval) {
        setApproval(data.approval);
        onDecided?.(data.approval);
      }
      if (!res.ok) setError(data.error || 'Something went wrong.');
    } catch {
      setError('Cannot reach Aura.');
    } finally {
      setBusy(null);
    }
  };

  if (missing) return null;
  if (!approval) return <Skeleton className="mt-3 h-24 rounded-2xl" />;
  const badge = approval.status === 'pending' ? null : STATUS_BADGE[approval.status];

  return (
    <Card variant="gradient" className="mt-3 p-4 animate-scale-in">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <span className="text-lg leading-none mt-0.5">🛡️</span>
          <div className="min-w-0">
            <p className="text-sm font-semibold break-words">{approval.summary}</p>
            <p className="text-[11px] text-[var(--muted-foreground)] mt-0.5">
              {sourceName(approval.source)} · {new Date(approval.createdAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
            </p>
          </div>
        </div>
        {badge && (
          <Badge variant={badge.variant} className="shrink-0">
            {approval.status === 'approved' && <CheckIcon size={10} />} {badge.label}
          </Badge>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-500 bg-red-500/10 rounded-lg p-2">{error}</p>
      )}

      {approval.status === 'pending' && (
        <div className="flex items-center gap-2 mt-3">
          <Button onClick={() => act('approve')} disabled={busy !== null} loading={busy === 'approve'} size="sm" icon={<CheckIcon size={12} />}>
            Approve
          </Button>
          <Button onClick={() => act('skip')} disabled={busy !== null} loading={busy === 'skip'} variant="secondary" size="sm">
            Skip
          </Button>
        </div>
      )}
    </Card>
  );
}

/** Everything waiting for the user's OK, in one place (the Activity page) */
export function ApprovalsList() {
  const [items, setItems] = useState<ApprovalView[] | null>(null);

  useEffect(() => {
    fetch('/api/approvals')
      .then(r => (r.ok ? r.json() : { approvals: [] }))
      .then(d => setItems(d.approvals ?? []))
      .catch(() => setItems([]));
  }, []);

  if (!items || items.length === 0) return null;
  return (
    <section>
      <h2 className="text-xs font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-1 flex items-center gap-2"><span>🛡️</span><span>Waiting for your OK</span></h2>
      <p className="text-xs text-[var(--muted-foreground)] mb-1">
        Things Aura wanted to do on its own but left for you to decide.
      </p>
      {items.map(a => <ApprovalCard key={a.id} id={a.id} initial={a} />)}
    </section>
  );
}
