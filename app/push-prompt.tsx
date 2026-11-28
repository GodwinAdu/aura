'use client';

import { useState, useEffect } from 'react';
import { Card, Button } from './components/ui';
import { BellIcon, XIcon } from './components/icons';

function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function subscribe(): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const { publicKey } = await fetch('/api/push/key').then(r => r.json());
  const subscription = await registration.pushManager.getSubscription()
    ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  const res = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'subscribe', subscription: subscription.toJSON() }),
  });
  return res.ok;
}

export function PushPrompt() {
  const [show, setShow] = useState(false);
  const [permission, setPermission] = useState<string>('default');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!('Notification' in window)) return;
    setPermission(Notification.permission);
    if (Notification.permission === 'granted') {
      subscribe().catch(() => {});
    } else if (Notification.permission === 'default') {
      const t = setTimeout(() => setShow(true), 5000);
      return () => clearTimeout(t);
    }
  }, []);

  const requestPermission = async () => {
    setError('');
    setLoading(true);
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result !== 'granted') {
      setShow(false);
      setLoading(false);
      return;
    }
    try {
      if (await subscribe()) setShow(false);
      else setError('This browser can\'t receive notifications from Aura.');
    } catch {
      setError('Could not turn on notifications. Notifications need https or localhost.');
    }
    setLoading(false);
  };

  if (!show || permission === 'denied') return null;
  if (permission === 'granted' && !error) return null;

  return (
    <div className="fixed top-20 left-4 right-4 md:left-auto md:right-4 md:w-96 z-50 animate-slide-down">
      <Card variant="elevated" className="p-5 border-gradient glow-aura">
        <button 
          onClick={() => setShow(false)}
          className="absolute top-3 right-3 p-1 text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
        >
          <XIcon size={16} />
        </button>
        
        <div className="flex items-start gap-4">
          <div className="shrink-0 p-3 rounded-2xl bg-gradient-to-br from-violet-500/20 to-purple-500/20">
            <BellIcon size={24} className="text-violet-400" />
          </div>
          <div className="flex-1">
            <p className="text-base font-semibold mb-1">Stay in the loop</p>
            <p className="text-sm text-[var(--muted-foreground)] leading-relaxed">
              Get Aura&apos;s messages on this device — morning briefings, important emails, 
              and meeting reminders.
            </p>
          </div>
        </div>

        {error && (
          <p className="text-xs text-red-500 mt-3 bg-red-500/10 rounded-lg p-2">{error}</p>
        )}

        <div className="flex gap-3 mt-5">
          <Button onClick={requestPermission} loading={loading} className="flex-1">
            Turn on notifications
          </Button>
          <Button onClick={() => setShow(false)} variant="ghost" className="flex-1">
            Later
          </Button>
        </div>
      </Card>
    </div>
  );
}
