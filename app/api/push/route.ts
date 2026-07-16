import { NextRequest, NextResponse } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';

// POST /api/push — Store subscription or send notification
export async function POST(req: NextRequest) {
  const body = await req.json();

  if (body.action === 'subscribe') {
    // Store push subscription
    const subscriptions = await storageGet<any[]>('push_subscriptions') || [];
    subscriptions.push(body.subscription);
    await storageSet('push_subscriptions', subscriptions);
    return NextResponse.json({ subscribed: true });
  }

  if (body.action === 'send') {
    // Store notification for the frontend to pick up
    const notifications = await storageGet<any[]>('push_notifications') || [];
    notifications.unshift({
      id: `push_${Date.now()}`,
      title: body.title,
      body: body.message,
      icon: body.icon || '🔔',
      timestamp: new Date().toISOString(),
      read: false,
    });
    await storageSet('push_notifications', notifications.slice(0, 50));
    return NextResponse.json({ sent: true });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}

export async function GET() {
  const notifications = await storageGet<any[]>('push_notifications') || [];
  return NextResponse.json({
    notifications: notifications.filter((n: any) => !n.read),
    count: notifications.length,
  });
}
