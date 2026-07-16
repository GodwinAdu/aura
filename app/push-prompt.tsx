'use client';
import { useState, useEffect } from 'react';

export function PushPrompt() {
  const [show, setShow] = useState(false);
  const [permission, setPermission] = useState<string>('default');

  useEffect(() => {
    if ('Notification' in window) {
      setPermission(Notification.permission);
      if (Notification.permission === 'default') {
        // Show prompt after 5 seconds
        const t = setTimeout(() => setShow(true), 5000);
        return () => clearTimeout(t);
      }
    }
  }, []);

  const requestPermission = async () => {
    const result = await Notification.requestPermission();
    setPermission(result);
    setShow(false);
    if (result === 'granted') {
      // Register for push (store subscription on backend)
      // For now, just use browser notifications
      try {
        await fetch('/api/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'subscribe',
            subscription: { granted: true, userAgent: navigator.userAgent, registeredAt: new Date().toISOString() },
          }),
        });
      } catch { /* Best effort */ }
    }
  };

  if (!show || permission !== 'default') return null;

  return (
    <div className="fixed bottom-20 left-4 right-4 md:left-auto md:right-4 md:w-80 z-50 bg-[var(--background)] border border-violet-500/30 rounded-xl p-4 shadow-xl shadow-violet-500/5">
      <p className="text-sm font-medium">Enable notifications?</p>
      <p className="text-xs text-[var(--muted-foreground)] mt-1">Get notified when Aura acts on your behalf — new emails, reminders, and more.</p>
      <div className="flex gap-2 mt-3">
        <button onClick={requestPermission} className="flex-1 px-3 py-1.5 text-xs font-medium bg-violet-600 text-white rounded-lg hover:bg-violet-500">Enable</button>
        <button onClick={() => setShow(false)} className="flex-1 px-3 py-1.5 text-xs font-medium border border-[var(--border)] rounded-lg hover:bg-[var(--muted)]/50">Later</button>
      </div>
    </div>
  );
}
