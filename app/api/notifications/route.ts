import { NextRequest, NextResponse } from 'next/server';
import { addNotification, listNotifications, markNotificationsRead } from '@/lib/notifications';

/**
 * Notifications API — notifications from Aura's autonomous runs. The chat UI polls this.
 *
 * GET /api/notifications — unread notifications
 * POST /api/notifications — add a notification
 * DELETE /api/notifications — mark all as read
 */

export async function GET() {
  const notifications = await listNotifications();
  const unread = notifications.filter(n => !n.read);
  return NextResponse.json({ notifications: unread, total: notifications.length, unreadCount: unread.length });
}

export async function POST(req: NextRequest) {
  const { type, title, message, priority, trigger } = await req.json().catch(() => ({}));
  if (!title || !message) {
    return NextResponse.json({ error: 'title and message required' }, { status: 400 });
  }
  const notification = await addNotification({ type, title, message, priority, trigger });
  return NextResponse.json({ added: true, notification });
}

export async function DELETE() {
  await markNotificationsRead();
  return NextResponse.json({ cleared: true });
}
