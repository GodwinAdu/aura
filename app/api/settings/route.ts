import { NextRequest, NextResponse } from 'next/server';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

/**
 * Settings API — saves to kernova-data/settings.json
 * Simple, reliable, persists across restarts.
 */

const SETTINGS_PATH = join(process.cwd(), 'kernova-data', 'settings.json');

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

function loadSettings(): Record<string, unknown> {
  try {
    if (existsSync(SETTINGS_PATH)) {
      const data = readFileSync(SETTINGS_PATH, 'utf-8');
      return { ...DEFAULT_SETTINGS, ...JSON.parse(data) };
    }
  } catch {}
  return DEFAULT_SETTINGS;
}

function saveSettings(settings: Record<string, unknown>): void {
  const dir = join(process.cwd(), 'kernova-data');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(SETTINGS_PATH, JSON.stringify(settings, null, 2));
}

export async function GET() {
  return NextResponse.json(loadSettings());
}

export async function PUT(req: NextRequest) {
  const updates = await req.json();
  const current = loadSettings();
  const merged = { ...current, ...updates };
  saveSettings(merged);
  return NextResponse.json({ saved: true, settings: merged });
}
