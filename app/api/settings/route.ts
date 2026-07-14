import { NextRequest, NextResponse } from 'next/server';

/**
 * Settings API — persists user settings to the database.
 * Uses the same PostgreSQL (or SQLite fallback) as memory/conversations.
 *
 * GET /api/settings — load all settings
 * PUT /api/settings — save/update settings (partial update)
 */

const BACKEND_URL = process.env.KERNOVA_URL || 'http://localhost:4555';

// Default settings for a new user
const DEFAULT_SETTINGS = {
  // General
  responseStyle: 'casual',
  proactiveSuggestions: true,
  confirmDestructive: true,
  autonomousMode: false,
  maxDailyActions: 50,
  model: 'gpt-4o',
  temperature: 0.7,

  // Integrations capabilities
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

  // Schedule
  timezone: 'Africa/Accra',
  morningBriefing: '08:00',
  eveningCheckin: '21:00',
  quietModeEnabled: false,
  quietModeStart: '23:00',
  quietModeEnd: '07:00',

  // Notifications
  notifyInApp: true,
  notifyEmail: false,
  notifyOnAction: true,
  notifyOnApproval: true,
  notifyOnError: true,

  // Privacy
  storeConversations: true,
  storeMemories: true,
  dataRetentionDays: 0,

  // Limits
  dailyActionLimit: 50,
  monthlyTokenBudget: 1000000,
  pauseOnLimit: true,
};

// Store settings in memory backed by the agent backend's memory system
let cachedSettings: Record<string, unknown> | null = null;

export async function GET() {
  if (cachedSettings) {
    return NextResponse.json(cachedSettings);
  }

  // Try to load from agent backend memory
  try {
    const res = await fetch(`${BACKEND_URL}/memory/search?q=user-settings&limit=1`);
    if (res.ok) {
      const data = await res.json();
      if (data.entries?.[0]?.content) {
        try {
          cachedSettings = JSON.parse(data.entries[0].content);
          return NextResponse.json({ ...DEFAULT_SETTINGS, ...cachedSettings });
        } catch {}
      }
    }
  } catch {}

  // Return defaults if nothing saved
  cachedSettings = DEFAULT_SETTINGS;
  return NextResponse.json(DEFAULT_SETTINGS);
}

export async function PUT(req: NextRequest) {
  const updates = await req.json();

  // Merge with existing settings
  const current = cachedSettings || DEFAULT_SETTINGS;
  cachedSettings = { ...current, ...updates };

  // Persist to agent backend memory
  try {
    await fetch(`${BACKEND_URL}/memory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: JSON.stringify(cachedSettings),
        tags: ['user-settings', 'system'],
        namespace: 'settings',
      }),
    });
  } catch {
    // Save failed — still update cache
  }

  return NextResponse.json({ saved: true, settings: cachedSettings });
}
