'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

export default function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, any> | null>(null);
  const [activeTab, setActiveTab] = useState('general');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<{ connected: boolean; email?: string } | null>(null);

  // Load settings + integration status
  useEffect(() => {
    fetch('/api/settings').then(r => r.json()).then(setSettings).catch(() => {});
    fetch('/api/integrations').then(r => r.json()).then(d => setGoogleStatus(d.google)).catch(() => {});
  }, []);

  const update = useCallback(async (key: string, value: unknown) => {
    if (!settings) return;
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    setSaving(true); setSaved(false);
    await fetch('/api/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [key]: value }) });
    setSaving(false); setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }, [settings]);

  if (!settings) return <div className="flex items-center justify-center h-[100dvh]"><div className="w-6 h-6 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" /></div>;

  const tabs = [
    { id: 'general', label: 'General', icon: '⚙️' },
    { id: 'integrations', label: 'Integrations', icon: '🔌' },
    { id: 'schedule', label: 'Schedule', icon: '🕐' },
    { id: 'notifications', label: 'Alerts', icon: '🔔' },
    { id: 'rules', label: 'Rules', icon: '📋' },
    { id: 'privacy', label: 'Privacy', icon: '🔒' },
    { id: 'limits', label: 'Limits', icon: '📊' },
  ];

  return (
    <div className="h-[100dvh] pb-14 md:pb-0 flex flex-col bg-[var(--background)] text-[var(--foreground)]">
      <div className="shrink-0 px-4 pt-4 pb-2 border-b border-[var(--border)]">
        <div className="flex items-center justify-between mb-3">
          <Link href="/chat" className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]">← Back</Link>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold">Settings</h1>
            {saved && <span className="text-[10px] text-emerald-400 font-medium">✓ Saved</span>}
            {saving && <span className="text-[10px] text-[var(--muted-foreground)]">Saving...</span>}
          </div>
          <div className="w-10" />
        </div>
        <div className="flex gap-1 overflow-x-auto pb-1 no-scrollbar">
          {tabs.map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${activeTab === tab.id ? 'bg-violet-500/10 text-violet-400' : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50'}`}>
              <span className="text-sm">{tab.icon}</span><span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 max-w-2xl mx-auto w-full">
        {activeTab === 'general' && <GeneralTab s={settings} u={update} />}
        {activeTab === 'integrations' && <IntegrationsTab s={settings} u={update} google={googleStatus} />}
        {activeTab === 'schedule' && <ScheduleTab s={settings} u={update} />}
        {activeTab === 'notifications' && <NotificationsTab s={settings} u={update} />}
        {activeTab === 'rules' && <RulesTab />}
        {activeTab === 'privacy' && <PrivacyTab s={settings} u={update} />}
        {activeTab === 'limits' && <LimitsTab s={settings} u={update} />}
      </div>
    </div>
  );
}

function GeneralTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (<>
    <Card title="Agent Behavior" desc="How Aura responds and acts">
      <Row label="Response style"><Sel value={s.responseStyle} options={[['casual','Casual & friendly'],['professional','Professional'],['concise','Concise']]} onChange={v=>u('responseStyle',v)} /></Row>
      <Row label="Proactive suggestions"><Tog on={s.proactiveSuggestions} set={v=>u('proactiveSuggestions',v)} /></Row>
      <Row label="Confirm before risky actions"><Tog on={s.confirmDestructive} set={v=>u('confirmDestructive',v)} /></Row>
    </Card>
    <Card title="Autonomous Mode" desc="Let Aura act without asking">
      <Row label="Enable autonomous mode"><Tog on={s.autonomousMode} set={v=>u('autonomousMode',v)} /></Row>
      <Row label="Max actions per day"><Num value={s.maxDailyActions} set={v=>u('maxDailyActions',v)} /></Row>
    </Card>
    <Card title="Model" desc="AI model configuration">
      <Row label="Model"><Sel value={s.model} options={[['gpt-4o','GPT-4o'],['gpt-4o-mini','GPT-4o-mini']]} onChange={v=>u('model',v)} /></Row>
    </Card>
  </>);
}

function IntegrationsTab({ s, u, google }: { s: Record<string, any>; u: (k: string, v: any) => void; google: any }) {
  return (
    <Card title="Integrations" desc="Connect services so Aura can act on your behalf">
      {/* Google */}
      <div className="border border-[var(--border)] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between p-3">
          <div className="flex items-center gap-3">
            <span className="text-xl">🔗</span>
            <div>
              <p className="text-sm font-medium">Google (Gmail + Calendar)</p>
              <p className="text-[10px] text-[var(--muted-foreground)]">{google?.connected ? `${google.email}` : 'Not connected'}</p>
            </div>
          </div>
          {google?.connected ? <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-medium">✓ Active</span> : <a href="/api/auth/google" className="text-[10px] px-2.5 py-1 rounded-full bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 font-medium">Connect</a>}
        </div>

        {google?.connected && (
          <div className="border-t border-[var(--border)] p-3 space-y-3">
            {/* Gmail Permissions */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">📧 Gmail</p>
                <div className="flex gap-5 text-[8px] text-[var(--muted-foreground)]"><span>Allow</span><span>Auto</span></div>
              </div>
              <div className="space-y-1.5">
                <CapRow label="Read inbox" desc="View and search emails" on={s.google_readInbox} auto={s.google_autoReadInbox} onOn={()=>u('google_readInbox',!s.google_readInbox)} onAuto={()=>u('google_autoReadInbox',!s.google_autoReadInbox)} />
                <CapRow label="Send & reply emails" desc="Send new emails and replies" on={s.google_sendEmail} auto={s.google_autoSendEmail} onOn={()=>u('google_sendEmail',!s.google_sendEmail)} onAuto={()=>u('google_autoSendEmail',!s.google_autoSendEmail)} risk />
                <CapRow label="Archive & organize" desc="Archive, star, label, mark read/unread" on={s.google_archiveEmail} auto={s.google_autoArchive} onOn={()=>u('google_archiveEmail',!s.google_archiveEmail)} onAuto={()=>u('google_autoArchive',!s.google_autoArchive)} />
                <CapRow label="Delete emails" desc="Trash, permanently delete, mark as spam" on={s.google_deleteEmail} auto={s.google_autoDeleteEmail} onOn={()=>u('google_deleteEmail',!s.google_deleteEmail)} onAuto={()=>u('google_autoDeleteEmail',!s.google_autoDeleteEmail)} risk />
              </div>
            </div>

            {/* Calendar Permissions */}
            <div className="pt-2 border-t border-[var(--border)]/50">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">📅 Calendar</p>
                <div className="flex gap-5 text-[8px] text-[var(--muted-foreground)]"><span>Allow</span><span>Auto</span></div>
              </div>
              <div className="space-y-1.5">
                <CapRow label="Read calendar" desc="View schedule and events" on={s.google_readCalendar} auto={false} onOn={()=>u('google_readCalendar',!s.google_readCalendar)} onAuto={null} />
                <CapRow label="Create events" desc="Add new events to calendar" on={s.google_createEvent} auto={s.google_autoCreateEvent} onOn={()=>u('google_createEvent',!s.google_createEvent)} onAuto={()=>u('google_autoCreateEvent',!s.google_autoCreateEvent)} />
                <CapRow label="Delete events" desc="Remove events from calendar" on={s.google_deleteEvent} auto={s.google_autoDeleteEvent} onOn={()=>u('google_deleteEvent',!s.google_deleteEvent)} onAuto={()=>u('google_autoDeleteEvent',!s.google_autoDeleteEvent)} risk />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* GitHub */}
      <div className="border border-[var(--border)] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between p-3">
          <div className="flex items-center gap-3">
            <span className="text-xl">🐙</span>
            <div>
              <p className="text-sm font-medium">GitHub</p>
              <p className="text-[10px] text-[var(--muted-foreground)]">{s.github_readRepos !== undefined ? 'Configured' : 'Not connected'}</p>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-medium">Token</span>
        </div>
        <div className="border-t border-[var(--border)] p-3 space-y-1.5">
          <CapRow label="Read repos" desc="View repositories and code" on={s.github_readRepos} auto={false} onOn={()=>u('github_readRepos',!s.github_readRepos)} onAuto={null} />
          <CapRow label="Write repos" desc="Create issues, PRs, commits" on={s.github_writeRepos} auto={false} onOn={()=>u('github_writeRepos',!s.github_writeRepos)} onAuto={null} risk />
          <CapRow label="Manage issues" desc="Create, close, label issues" on={s.github_manageIssues} auto={false} onOn={()=>u('github_manageIssues',!s.github_manageIssues)} onAuto={null} />
        </div>
      </div>

      {/* Notion */}
      <div className="border border-[var(--border)] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between p-3">
          <div className="flex items-center gap-3">
            <span className="text-xl">📝</span>
            <div>
              <p className="text-sm font-medium">Notion</p>
              <p className="text-[10px] text-[var(--muted-foreground)]">{s.notion_read !== undefined ? 'Configured' : 'Not connected'}</p>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-medium">Token</span>
        </div>
        <div className="border-t border-[var(--border)] p-3 space-y-1.5">
          <CapRow label="Read pages & databases" desc="Search, view pages, query databases" on={s.notion_read} auto={false} onOn={()=>u('notion_read',!s.notion_read)} onAuto={null} />
          <CapRow label="Write & create" desc="Create pages, update content, add blocks" on={s.notion_write} auto={false} onOn={()=>u('notion_write',!s.notion_write)} onAuto={null} risk />
        </div>
      </div>

      {/* Slack */}
      <div className="border border-[var(--border)] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between p-3">
          <div className="flex items-center gap-3">
            <span className="text-xl">💬</span>
            <div>
              <p className="text-sm font-medium">Slack</p>
              <p className="text-[10px] text-[var(--muted-foreground)]">{s.slack_read !== undefined ? 'Configured' : 'Not connected'}</p>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-medium">Token</span>
        </div>
        <div className="border-t border-[var(--border)] p-3 space-y-1.5">
          <CapRow label="Read channels & messages" desc="View channels, messages, threads" on={s.slack_read} auto={false} onOn={()=>u('slack_read',!s.slack_read)} onAuto={null} />
          <CapRow label="Write & react" desc="Set status, add reactions" on={s.slack_write} auto={false} onOn={()=>u('slack_write',!s.slack_write)} onAuto={null} />
          <CapRow label="Send messages" desc="Post to channels and DMs" on={s.slack_sendMessage} auto={false} onOn={()=>u('slack_sendMessage',!s.slack_sendMessage)} onAuto={null} risk />
        </div>
      </div>

      {/* WhatsApp */}
      <div className="border border-[var(--border)] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between p-3">
          <div className="flex items-center gap-3">
            <span className="text-xl">📱</span>
            <div>
              <p className="text-sm font-medium">WhatsApp</p>
              <p className="text-[10px] text-[var(--muted-foreground)]">{s.whatsapp_read !== undefined ? 'Configured' : 'Not connected'}</p>
            </div>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-medium">Token</span>
        </div>
        <div className="border-t border-[var(--border)] p-3 space-y-1.5">
          <CapRow label="Read messages" desc="View incoming messages and contacts" on={s.whatsapp_read} auto={false} onOn={()=>u('whatsapp_read',!s.whatsapp_read)} onAuto={null} />
          <CapRow label="Send messages" desc="Send texts, media, and templates" on={s.whatsapp_send} auto={false} onOn={()=>u('whatsapp_send',!s.whatsapp_send)} onAuto={null} risk />
        </div>
      </div>

      {/* Coming soon */}
      {['Telegram 📱', 'Linear 📐', 'Discord 🎮'].map(n => (
        <div key={n} className="flex items-center justify-between p-3 border border-[var(--border)] rounded-lg opacity-60">
          <p className="text-sm">{n}</p><span className="text-[9px] px-2 py-0.5 rounded-full bg-[var(--muted)] text-[var(--muted-foreground)]">Soon</span>
        </div>
      ))}
    </Card>
  );
}

function ScheduleTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (<>
    <Card title="Schedule" desc="When Aura is active and sends messages">
      <Row label="Timezone"><Sel value={s.timezone} options={[['Africa/Accra','Africa/Accra (GMT)'],['America/New_York','US Eastern'],['Europe/London','London'],['Asia/Tokyo','Tokyo']]} onChange={v=>u('timezone',v)} /></Row>
      <Row label="Morning briefing"><input type="time" value={s.morningBriefing} onChange={e=>u('morningBriefing',e.target.value)} className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" /></Row>
      <Row label="Evening check-in"><input type="time" value={s.eveningCheckin} onChange={e=>u('eveningCheckin',e.target.value)} className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" /></Row>
    </Card>
    <Card title="Quiet Mode" desc="No proactive messages during these hours">
      <Row label="Enable quiet mode"><Tog on={s.quietModeEnabled} set={v=>u('quietModeEnabled',v)} /></Row>
      {s.quietModeEnabled && <>
        <Row label="From"><input type="time" value={s.quietModeStart} onChange={e=>u('quietModeStart',e.target.value)} className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" /></Row>
        <Row label="Until"><input type="time" value={s.quietModeEnd} onChange={e=>u('quietModeEnd',e.target.value)} className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" /></Row>
      </>}
    </Card>
  </>);
}

function NotificationsTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (
    <Card title="Notifications" desc="How Aura alerts you">
      <Row label="In-app notifications"><Tog on={s.notifyInApp} set={v=>u('notifyInApp',v)} /></Row>
      <Row label="Email notifications"><Tog on={s.notifyEmail} set={v=>u('notifyEmail',v)} /></Row>
      <Row label="Notify on actions taken"><Tog on={s.notifyOnAction} set={v=>u('notifyOnAction',v)} /></Row>
      <Row label="Notify on approvals needed"><Tog on={s.notifyOnApproval} set={v=>u('notifyOnApproval',v)} /></Row>
      <Row label="Notify on errors"><Tog on={s.notifyOnError} set={v=>u('notifyOnError',v)} /></Row>
    </Card>
  );
}

function RulesTab() {
  const [rules, setRules] = useState<string[]>([]);
  const [newRule, setNewRule] = useState('');

  const add = () => { if (!newRule.trim()) return; setRules([...rules, newRule.trim()]); setNewRule(''); };
  const remove = (i: number) => setRules(rules.filter((_, j) => j !== i));

  return (
    <Card title="Standing Rules" desc="Rules Aura ALWAYS follows. These override default behavior.">
      <div className="flex gap-2">
        <input value={newRule} onChange={e => setNewRule(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} placeholder='"Never send emails without asking me first"' className="flex-1 px-3 py-2 text-sm border border-[var(--border)] rounded-lg bg-[var(--background)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-violet-500" />
        <button onClick={add} disabled={!newRule.trim()} className="px-3 py-2 text-xs font-medium bg-violet-600 text-white rounded-lg hover:bg-violet-500 disabled:opacity-40">Add</button>
      </div>
      {rules.length === 0 ? <p className="text-xs text-[var(--muted-foreground)] text-center py-3">No rules yet. Example: &quot;Always ask before sending emails&quot;</p> : (
        <div className="space-y-1.5 mt-2">{rules.map((r, i) => (
          <div key={i} className="flex items-center gap-2 p-2.5 border border-[var(--border)] rounded-lg">
            <p className="flex-1 text-xs">{r}</p>
            <button onClick={() => remove(i)} className="text-[var(--muted-foreground)] hover:text-red-400 text-xs">✕</button>
          </div>
        ))}</div>
      )}
    </Card>
  );
}

function PrivacyTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (<>
    <Card title="Data Storage" desc="What Aura stores">
      <Row label="Store conversations"><Tog on={s.storeConversations} set={v=>u('storeConversations',v)} /></Row>
      <Row label="Store memories (facts)"><Tog on={s.storeMemories} set={v=>u('storeMemories',v)} /></Row>
      <Row label="Retention (days, 0=forever)"><Num value={s.dataRetentionDays} set={v=>u('dataRetentionDays',v)} /></Row>
    </Card>
    <Card title="Your Data" desc="Export or delete">
      <button className="w-full py-2.5 text-sm font-medium border border-[var(--border)] rounded-lg hover:bg-[var(--muted)]/50">📥 Export all data</button>
      <button className="w-full py-2.5 text-sm font-medium border border-red-500/30 text-red-400 rounded-lg hover:bg-red-500/5">🗑️ Delete all data</button>
    </Card>
  </>);
}

function LimitsTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (
    <Card title="Usage Limits" desc="Prevent runaway actions">
      <Row label="Daily action limit"><Num value={s.dailyActionLimit} set={v=>u('dailyActionLimit',v)} /></Row>
      <Row label="Monthly token budget"><Num value={s.monthlyTokenBudget} set={v=>u('monthlyTokenBudget',v)} /></Row>
      <Row label="Pause on limit hit"><Tog on={s.pauseOnLimit} set={v=>u('pauseOnLimit',v)} /></Row>
    </Card>
  );
}

// ─── Shared Components ─────────────────────────────────

function Card({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return <div className="border border-[var(--border)] rounded-xl p-4 space-y-3"><div><p className="text-sm font-semibold">{title}</p><p className="text-[11px] text-[var(--muted-foreground)]">{desc}</p></div>{children}</div>;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-1"><p className="text-[13px] font-medium flex-1">{label}</p>{children}</div>;
}

function Tog({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return <button onClick={() => set(!on)} className={`shrink-0 w-9 h-5 rounded-full transition-colors ${on ? 'bg-violet-500' : 'bg-[var(--border)]'}`}><span className={`block w-4 h-4 rounded-full bg-white shadow-sm transition-transform ml-0.5 ${on ? 'translate-x-4' : ''}`}/></button>;
}

function Sel({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return <select value={value} onChange={e => onChange(e.target.value)} className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]">{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}

function Num({ value, set }: { value: number; set: (v: number) => void }) {
  return <input type="number" value={value} onChange={e => set(parseInt(e.target.value) || 0)} className="w-20 px-2 py-1 text-xs text-center border border-[var(--border)] rounded-lg bg-[var(--background)]" />;
}

function CapRow({ label, desc, on, auto, onOn, onAuto, risk }: { label: string; desc: string; on: boolean; auto: boolean; onOn: () => void; onAuto: (() => void) | null; risk?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5"><p className="text-[11px] font-medium">{label}</p>{risk && <span className="text-[7px] px-1 bg-red-500/10 text-red-400 rounded">Risk</span>}</div>
        <p className="text-[9px] text-[var(--muted-foreground)]">{desc}</p>
      </div>
      <div className="flex gap-3 shrink-0">
        <button onClick={onOn} className={`w-7 h-3.5 rounded-full transition-colors ${on ? 'bg-violet-500' : 'bg-[var(--border)]'}`}><span className={`block w-3 h-3 rounded-full bg-white shadow-sm transition-transform ml-0.5 ${on ? 'translate-x-3.5' : ''}`}/></button>
        {onAuto ? (
          <button onClick={onAuto} className={`w-7 h-3.5 rounded-full transition-colors ${auto ? 'bg-purple-500' : 'bg-[var(--border)]'}`}><span className={`block w-3 h-3 rounded-full bg-white shadow-sm transition-transform ml-0.5 ${auto ? 'translate-x-3.5' : ''}`}/></button>
        ) : (
          <div className="w-7 h-3.5 rounded-full bg-[var(--border)]/30 opacity-30 cursor-not-allowed" />
        )}
      </div>
    </div>
  );
}
