'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState('general');

  const tabs = [
    { id: 'general', label: 'General', icon: '⚙️' },
    { id: 'memory', label: 'Memory', icon: '🧠' },
    { id: 'schedule', label: 'Schedule', icon: '🕐' },
    { id: 'integrations', label: 'Integrations', icon: '🔌' },
    { id: 'privacy', label: 'Privacy', icon: '🔒' },
  ];

  return (
    <div className="flex h-[100dvh] bg-[var(--background)] text-[var(--foreground)] pb-14 md:pb-0">
      {/* Back to chat */}
      <div className="flex flex-col h-full w-full max-w-3xl mx-auto">
        {/* Header */}
        <div className="shrink-0 px-4 pt-4 pb-2 border-b border-[var(--border)]">
          <div className="flex items-center justify-between mb-3">
            <Link href="/chat" className="flex items-center gap-2 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
              ← Back to chat
            </Link>
            <h1 className="text-lg font-semibold">Settings</h1>
            <div className="w-20" />
          </div>

          {/* Tabs */}
          <div className="flex gap-1 overflow-x-auto pb-1 no-scrollbar">
            {tabs.map(tab => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${activeTab === tab.id ? 'bg-violet-500/10 text-violet-400' : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50'}`}>
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {activeTab === 'general' && <GeneralSettings />}
          {activeTab === 'memory' && <MemorySettings />}
          {activeTab === 'schedule' && <ScheduleSettings />}
          {activeTab === 'integrations' && <IntegrationsSettings />}
          {activeTab === 'privacy' && <PrivacySettings />}
        </div>
      </div>
    </div>
  );
}

function GeneralSettings() {
  return (
    <>
      <Card title="Agent Behavior" desc="How Aura responds and acts">
        <Setting label="Response style" desc="How Aura communicates with you">
          <select className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]">
            <option>Casual & friendly</option>
            <option>Professional</option>
            <option>Concise</option>
          </select>
        </Setting>
        <Setting label="Proactive suggestions" desc="Aura offers help without being asked">
          <Toggle />
        </Setting>
        <Setting label="Confirm before actions" desc="Ask before taking significant actions">
          <Toggle defaultOn />
        </Setting>
      </Card>
      <Card title="Autonomous Mode" desc="Let Aura act on your behalf without asking">
        <Setting label="Enable autonomous mode" desc="Aura takes actions proactively based on triggers">
          <Toggle />
        </Setting>
        <Setting label="Max daily actions" desc="Limit automated actions per day">
          <input type="number" defaultValue={50} min={1} max={500} className="w-16 px-2 py-1 text-xs text-center border border-[var(--border)] rounded-lg bg-[var(--background)]" />
        </Setting>
      </Card>
    </>
  );
}

function MemorySettings() {
  return (
    <>
      <Card title="Memory Storage" desc="What Aura remembers about you">
        <Setting label="Store conversations" desc="Keep chat history for context">
          <Toggle defaultOn />
        </Setting>
        <Setting label="Store personal facts" desc="Remember your name, preferences, goals">
          <Toggle defaultOn />
        </Setting>
        <Setting label="Memory provider" desc="Where memories are stored">
          <select className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]">
            <option>PostgreSQL (Neon)</option>
            <option>SQLite (local)</option>
          </select>
        </Setting>
      </Card>
      <Card title="Memory Management" desc="View and manage stored data">
        <button className="w-full py-2.5 text-sm font-medium border border-[var(--border)] rounded-lg hover:bg-[var(--muted)]/50 transition-colors">📥 Export all memories</button>
        <button className="w-full py-2.5 text-sm font-medium border border-red-500/30 text-red-400 rounded-lg hover:bg-red-500/5 transition-colors">🗑️ Clear all memories</button>
      </Card>
    </>
  );
}

function ScheduleSettings() {
  return (
    <>
      <Card title="Active Hours" desc="When Aura sends proactive messages">
        <Setting label="Timezone" desc="Your local timezone">
          <select className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]">
            <option>Africa/Accra (GMT)</option>
            <option>America/New_York (EST)</option>
            <option>Europe/London (GMT)</option>
            <option>Asia/Tokyo (JST)</option>
          </select>
        </Setting>
        <Setting label="Morning briefing" desc="Daily summary at this time">
          <input type="time" defaultValue="08:00" className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" />
        </Setting>
        <Setting label="Evening check-in" desc="Daily habit review">
          <input type="time" defaultValue="21:00" className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" />
        </Setting>
      </Card>
      <Card title="Quiet Mode" desc="Pause notifications during these hours">
        <Setting label="Enable quiet mode" desc="No proactive messages during quiet hours">
          <Toggle />
        </Setting>
      </Card>
    </>
  );
}

function IntegrationsSettings() {
  const integrations = [
    { name: 'Google Calendar', icon: '📅', status: 'coming soon', desc: 'Sync your calendar events' },
    { name: 'Gmail', icon: '📧', status: 'coming soon', desc: 'Read and draft emails' },
    { name: 'Notion', icon: '📝', status: 'coming soon', desc: 'Sync notes and docs' },
    { name: 'Slack', icon: '💬', status: 'coming soon', desc: 'Read and respond to messages' },
    { name: 'GitHub', icon: '🐙', status: 'coming soon', desc: 'Track repos and PRs' },
    { name: 'Spotify', icon: '🎵', status: 'coming soon', desc: 'Music recommendations' },
  ];

  return (
    <Card title="Connected Services" desc="Integrations let Aura interact with your other tools">
      <div className="space-y-2">
        {integrations.map((i) => (
          <div key={i.name} className="flex items-center justify-between p-3 border border-[var(--border)] rounded-lg">
            <div className="flex items-center gap-3">
              <span className="text-xl">{i.icon}</span>
              <div>
                <p className="text-sm font-medium">{i.name}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">{i.desc}</p>
              </div>
            </div>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--muted)] text-[var(--muted-foreground)]">{i.status}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function PrivacySettings() {
  return (
    <>
      <Card title="Data Privacy" desc="Control what Aura stores">
        <Setting label="Share anonymous analytics" desc="Help improve Aura (no personal data)">
          <Toggle />
        </Setting>
        <Setting label="Data retention" desc="Auto-delete memories after (days). 0 = forever">
          <input type="number" defaultValue={0} min={0} max={365} className="w-16 px-2 py-1 text-xs text-center border border-[var(--border)] rounded-lg bg-[var(--background)]" />
        </Setting>
      </Card>
      <Card title="Danger Zone" desc="Irreversible actions">
        <button className="w-full py-2.5 text-sm font-medium border border-red-500/30 text-red-400 rounded-lg hover:bg-red-500/5 transition-colors">🗑️ Delete all my data</button>
      </Card>
    </>
  );
}

// ─── Shared Components ───────────────────────────────────

function Card({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="border border-[var(--border)] rounded-xl p-4 space-y-3">
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-[11px] text-[var(--muted-foreground)]">{desc}</p>
      </div>
      {children}
    </div>
  );
}

function Setting({ label, desc, children }: { label: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium">{label}</p>
        <p className="text-[10px] text-[var(--muted-foreground)]">{desc}</p>
      </div>
      {children}
    </div>
  );
}

function Toggle({ defaultOn = false }: { defaultOn?: boolean }) {
  const [on, setOn] = useState(defaultOn);
  return (
    <button onClick={() => setOn(!on)} className={`shrink-0 w-9 h-5 rounded-full transition-colors ${on ? 'bg-violet-500' : 'bg-[var(--border)]'}`}>
      <span className={`block w-4 h-4 rounded-full bg-white shadow-sm transition-transform ml-0.5 ${on ? 'translate-x-4' : ''}`} />
    </button>
  );
}
