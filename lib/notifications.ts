/**
 * In-app notifications and push alerts, stored for the web app to pick up.
 * Used by the notifications/push API routes and by the notify-user tool.
 */

import { storageGet, storageSet } from './storage';

export interface Notification {
  id: string;
  type: 'email' | 'calendar' | 'reminder' | 'habit' | 'report' | 'info';
  title: string;
  body: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  trigger: string;
  read: boolean;
  createdAt: string;
}

export interface PushNotification {
  id: string;
  title: string;
  body: string;
  icon: string;
  timestamp: string;
  read: boolean;
}

const newId = (prefix: string) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

export async function listNotifications(): Promise<Notification[]> {
  return await storageGet<Notification[]>('notifications') || [];
}

/** Adds a notification (the newest 50 are kept) */
export async function addNotification(input: {
  title: string;
  message: string;
  type?: Notification['type'];
  priority?: Notification['priority'];
  trigger?: string;
}): Promise<Notification> {
  const notification: Notification = {
    id: newId('notif'),
    type: input.type || 'info',
    title: input.title,
    body: input.message,
    priority: input.priority || 'medium',
    trigger: input.trigger || 'manual',
    read: false,
    createdAt: new Date().toISOString(),
  };
  const existing = await listNotifications();
  await storageSet('notifications', [notification, ...existing].slice(0, 50));
  return notification;
}

export async function markNotificationsRead(): Promise<void> {
  const existing = await listNotifications();
  await storageSet('notifications', existing.map(n => ({ ...n, read: true })));
}

export async function listPushNotifications(): Promise<PushNotification[]> {
  return await storageGet<PushNotification[]>('push_notifications') || [];
}

/** Queues a push alert for the web app to show (the newest 50 are kept) */
export async function addPushNotification(input: { title: string; message: string; icon?: string }): Promise<PushNotification> {
  const push: PushNotification = {
    id: newId('push'),
    title: input.title,
    body: input.message,
    icon: input.icon || '🔔',
    timestamp: new Date().toISOString(),
    read: false,
  };
  const existing = await listPushNotifications();
  await storageSet('push_notifications', [push, ...existing].slice(0, 50));
  return push;
}
