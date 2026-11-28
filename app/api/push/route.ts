import { NextRequest, NextResponse } from 'next/server';
import { addPushNotification, listPushNotifications } from '@/lib/notifications';
import { removeSubscription, saveSubscription, sendPush } from '@/lib/push';

/**
 * POST /api/push
 *   { action: 'subscribe', subscription }   — save this browser's Web Push subscription
 *   { action: 'unsubscribe', endpoint }      — forget it
 *   { action: 'send', title, message }       — notify (in-app list + Web Push)
 * GET /api/push — unread in-app alerts
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));

  if (body.action === 'subscribe') {
    if (!(await saveSubscription(body.subscription))) {
      return NextResponse.json({ error: 'A Web Push subscription (endpoint and keys) is required' }, { status: 400 });
    }
    return NextResponse.json({ subscribed: true });
  }

  if (body.action === 'unsubscribe') {
    if (typeof body.endpoint === 'string') await removeSubscription(body.endpoint);
    return NextResponse.json({ unsubscribed: true });
  }

  if (body.action === 'send') {
    if (!body.title || !body.message) {
      return NextResponse.json({ error: 'title and message required' }, { status: 400 });
    }
    await addPushNotification({ title: body.title, message: body.message, icon: body.icon });
    const delivered = await sendPush({ title: body.title, body: body.message });
    return NextResponse.json({ sent: true, delivered });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}

export async function GET() {
  const notifications = await listPushNotifications();
  return NextResponse.json({
    notifications: notifications.filter(n => !n.read),
    count: notifications.length,
  });
}
