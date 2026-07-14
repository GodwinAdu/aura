import { NextRequest, NextResponse } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';

/**
 * Notifications API — stores and retrieves autonomous agent notifications.
 * 
 * When triggers fire and the agent finds something noteworthy, it saves
 * to this notification system. The chat UI polls this endpoint.
 *
 * GET /api/notifications — get unread notifications
 * POST /api/notifications — add a notification (called by triggers internally)
 * DELETE /api/notifications — mark all as read
 */

interface Notification {
  id: string;
  type: 'email' | 'calendar' | 'reminder' | 'habit' | 'report' | 'info';
  title: string;
  body: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  trigger: string;
  read: boolean;
  createdAt: string;
}

export async function GET() {
  const notifications = await storageGet<Notification[]>('notifications') || [];
  const unread = notifications.filter(n => !n.read);
  return NextResponse.json({ notifications: unread, total: notifications.length, unreadCount: unread.length });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { type, title, message, priority, trigger } = body;

  if (!title || !message) {
    return NextResponse.json({ error: 'title and message required' }, { status: 400 });
  }

  const notification: Notification = {
    id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: type || 'info',
    title,
    body: message,
    priority: priority || 'medium',
    trigger: trigger || 'manual',
    read: false,
    createdAt: new Date().toISOString(),
  };

  const existing = await storageGet<Notification[]>('notifications') || [];
  // Keep last 50 notifications
  const updated = [notification, ...existing].slice(0, 50);
  await storageSet('notifications', updated);

  return NextResponse.json({ added: true, notification });
}

export async function DELETE() {
  const existing = await storageGet<Notification[]>('notifications') || [];
  const marked = existing.map(n => ({ ...n, read: true }));
  await storageSet('notifications', marked);
  return NextResponse.json({ cleared: true });
}
