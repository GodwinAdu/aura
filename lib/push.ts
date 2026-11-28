/**
 * Web Push: real notifications on the user's phone and computer, even when Aura is closed.
 *
 * Keys (VAPID) come from AURA_VAPID_PUBLIC_KEY / AURA_VAPID_PRIVATE_KEY, or are generated once
 * and kept in storage. Each browser the user enables notifications on stores a subscription;
 * subscriptions the browser has revoked are removed the first time a push to them fails.
 */

import webpush, { type PushSubscription } from 'web-push';
import { storageGet, storageSet } from './storage';

const SUBSCRIPTIONS_KEY = 'push_subscriptions';
const VAPID_KEY = 'vapid_keys';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

let keys: VapidKeys | null = null;

/** The VAPID keys, creating and saving them the first time */
export async function getVapidKeys(): Promise<VapidKeys> {
  if (keys) return keys;
  const fromEnv = process.env.AURA_VAPID_PUBLIC_KEY && process.env.AURA_VAPID_PRIVATE_KEY
    ? { publicKey: process.env.AURA_VAPID_PUBLIC_KEY, privateKey: process.env.AURA_VAPID_PRIVATE_KEY }
    : null;
  keys = fromEnv ?? await storageGet<VapidKeys>(VAPID_KEY);
  if (!keys?.publicKey || !keys?.privateKey) {
    keys = webpush.generateVAPIDKeys();
    await storageSet(VAPID_KEY, keys);
  }
  return keys;
}

/** Whether a stored subscription is a real Web Push subscription */
function isPushSubscription(value: unknown): value is PushSubscription {
  const s = value as PushSubscription;
  return typeof s?.endpoint === 'string' && s.endpoint.startsWith('https://')
    && typeof s.keys?.p256dh === 'string' && typeof s.keys?.auth === 'string';
}

export async function listSubscriptions(): Promise<PushSubscription[]> {
  const stored = await storageGet<unknown[]>(SUBSCRIPTIONS_KEY) ?? [];
  return stored.filter(isPushSubscription);
}

/** Saves a browser's subscription (one per endpoint, newest 20) */
export async function saveSubscription(subscription: unknown): Promise<boolean> {
  if (!isPushSubscription(subscription)) return false;
  const current = await listSubscriptions();
  const others = current.filter(s => s.endpoint !== subscription.endpoint);
  await storageSet(SUBSCRIPTIONS_KEY, [...others, subscription].slice(-20));
  return true;
}

export async function removeSubscription(endpoint: string): Promise<void> {
  const current = await listSubscriptions();
  await storageSet(SUBSCRIPTIONS_KEY, current.filter(s => s.endpoint !== endpoint));
}

export interface PushMessage {
  title: string;
  body: string;
  /** Page to open when the notification is tapped */
  url?: string;
  /** Notifications with the same tag replace each other */
  tag?: string;
}

/** Sends a notification to every subscribed browser; returns how many got it */
export async function sendPush(message: PushMessage): Promise<number> {
  const subscriptions = await listSubscriptions();
  if (subscriptions.length === 0) return 0;

  const { publicKey, privateKey } = await getVapidKeys();
  // Push services want a way to reach the sender; some reject mailto: on localhost
  const contact = process.env.AURA_VAPID_SUBJECT || 'https://github.com/GodwinAdu/kernova';
  const payload = JSON.stringify({ title: message.title, body: message.body, url: message.url || '/chat', tag: message.tag });

  let delivered = 0;
  await Promise.all(subscriptions.map(async subscription => {
    try {
      await webpush.sendNotification(subscription, payload, {
        vapidDetails: { subject: contact, publicKey, privateKey },
        TTL: 12 * 3600,
        urgency: 'normal',
      });
      delivered++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      // 404/410: the browser revoked this subscription
      if (status === 404 || status === 410) await removeSubscription(subscription.endpoint);
      else console.error('[push] Send failed:', status ?? (err as Error).message);
    }
  }));
  return delivered;
}
