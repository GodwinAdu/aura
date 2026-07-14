import { NextRequest, NextResponse } from 'next/server';
import { storageGet, storageSet } from '@/lib/storage';

const DEFAULT_SETTINGS = {
  responseStyle: 'casual',
  proactiveSuggestions: true,
  confirmDestructive: true,
  autonomousMode: false,
  maxDailyActions: 50,
  model: 'gpt-4o',
  temperature: 0.7,
  google_readInbox: true,
  google_sendEmail: true,
  google_archiveEmail: false,
  google_deleteEmail: false,
  google_readCalendar: true,
  google_createEvent: true,
  google_deleteEvent: false,
  google_autoReadInbox: false,
  google_autoSendEmail: false,
  google_autoArchive: false,
  google_autoCreateEvent: false,
  timezone: 'Africa/Accra',
  morningBriefing: '08:00',
  eveningCheckin: '21:00',
  quietModeEnabled: false,
  quietModeStart: '23:00',
  quietModeEnd: '07:00',
  notifyInApp: true,
  notifyEmail: false,
  notifyOnAction: true,
  notifyOnApproval: true,
  notifyOnError: true,
  storeConversations: true,
  storeMemories: true,
  dataRetentionDays: 0,
  dailyActionLimit: 50,
  monthlyTokenBudget: 1000000,
  pauseOnLimit: true,
};

export async function GET() {
  const saved = await storageGet<Record<string, unknown>>('settings');
  return NextResponse.json({ ...DEFAULT_SETTINGS, ...(saved || {}) });
}

export async function PUT(req: NextRequest) {
  const updates = await req.json();
  const current = await storageGet<Record<string, unknown>>('settings') || DEFAULT_SETTINGS;
  const merged = { ...current, ...updates };
  await storageSet('settings', merged);
  return NextResponse.json({ saved: true });
}
