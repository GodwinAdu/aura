'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

export default function SettingsPage() {
  const [activeTab, setActiveTab] = useState('general');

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
          <h1 className="text-lg font-semibold">Settings</h1>
          <div className="w-10" />
        </div>
        <div className="flex gap-1 overflow-x-auto pb-1 no-scrollbar">
          {tabs.map(tab => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${activeTab === tab.id ? 'bg-violet-500/10 text-violet-400' : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50'}`}>
              <span className="text-sm">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 max-w-2xl mx-auto w-full">
        {activeTab === 'general' && <GeneralTab />}
        {activeTab === 'integrations' && <IntegrationsTab />}
        {activeTab === 'schedule' && <ScheduleTab />}
        {activeTab === 'notifications' && <NotificationsTab />}
        {activeTab === 'rules' && <RulesTab />}
        {activeTab === 'privacy' && <PrivacyTab />}
        {activeTab === 'limits' && <LimitsTab />}
      </div>
    </div>
  );
}

function GeneralTab() {
  return (<>
    <Card title="Agent Behavior" desc="How Aura responds and acts">
      <Setting label="Response style"><Sel options={['Casual & friendly', 'Professional', 'Concise']} /></Setting>
      <Setting label="Proactive suggestions"><Toggle on /></Setting>
      <Setting label="Confirm destructive actions"><Toggle on /></Setting>
    </Card>
    <Card title="Autonomous Mode" desc="Let Aura act without asking">
      <Setting label="Enable autonomous mode"><Toggle /></Setting>
      <Setting label="Max actions per run"><NumInput defaultValue={10} /></Setting>
    </Card>
    <Card title="Model" desc="AI model configuration">
      <Setting label="Model"><Sel options={['GPT-4o', 'GPT-4o-mini', 'Claude 3.5']} /></Setting>
      <Setting label="Temperature"><NumInput defaultValue={0.7} min={0} max={2} step={0.1} /></Setting>
    </Card>
  </>);
}

function IntegrationsTab() {
  const [googleStatus, setGoogleStatus] = useState<{ connected: boolean; email?: string; name?: string } | null>(null);
  const [capabilities, setCapabilities] = useState({
    readInbox: true,
    sendEmail: true,
    archiveEmail: false,
    deleteEmail: false,
    readCalendar: true,
    createEvent: true,
    deleteEvent: false,
    autoReadInbox: false,
    autoSendEmail: false,
    autoArchive: false,
    autoCreateEvent: false,
  });

  useEffect(() => {
    fetch('/api/integrations').then(r => r.json()).then(d => setGoogleStatus(d.google)).catch(() => {});
  }, []);

  const toggleCap = (key: string) => {
    setCapabilities(prev => ({ ...prev, [key]: !prev[key as keyof typeof prev] }));
  };

  return (
    <Card title="Integrations" desc="Connect services so Aura can act on your behalf">
      <div className="space-y-2">
        {/* Google — real connection with capabilities */}
        <div className="border border-[var(--border)] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-3">
            <div className="flex items-center gap-3">
              <span className="text-xl">🔗</span>
              <div>
                <p className="text-sm font-medium">Google (Gmail + Calendar)</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">
                  {googleStatus?.connected ? `Connected as ${googleStatus.email}` : 'Read emails, send replies, manage calendar'}
                </p>
              </div>
            </div>
            {googleStatus?.connected ? (
              <span className="text-[10px] px-2.5 py-1 rounded-full font-medium bg-emerald-500/10 text-emerald-400">✓ Connected</span>
            ) : (
              <a href="/api/auth/google" className="text-[10px] px-2.5 py-1 rounded-full font-medium bg-violet-500/10 text-violet-400 hover:bg-violet-500/20">Connect</a>
            )}
          </div>

          {/* Capabilities — show when connected */}
          {googleStatus?.connected && (
            <div className="border-t border-[var(--border)] p-3 space-y-1">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">Permissions</p>
                <div className="flex gap-6 text-[9px] text-[var(--muted-foreground)]">
                  <span>Enabled</span>
                  <span>Auto</span>
                </div>
              </div>

              <CapRow label="Read inbox" desc="View email subjects and content" on={capabilities.readInbox} auto={capabilities.autoReadInbox} onToggle={() => toggleCap('readInbox')} onAuto={() => toggleCap('autoReadInbox')} />
              <CapRow label="Send emails" desc="Compose and send on your behalf" on={capabilities.sendEmail} auto={capabilities.autoSendEmail} onToggle={() => toggleCap('sendEmail')} onAuto={() => toggleCap('autoSendEmail')} risk />
              <CapRow label="Archive emails" desc="Move emails out of inbox" on={capabilities.archiveEmail} auto={capabilities.autoArchive} onToggle={() => toggleCap('archiveEmail')} onAuto={() => toggleCap('autoArchive')} />
              <CapRow label="Delete emails" desc="Permanently delete emails" on={capabilities.deleteEmail} auto={false} onToggle={() => toggleCap('deleteEmail')} onAuto={() => {}} risk />
              <CapRow label="Read calendar" desc="View events and schedule" on={capabilities.readCalendar} auto={false} onToggle={() => toggleCap('readCalendar')} onAuto={() => {}} />
              <CapRow label="Create events" desc="Add new calendar events" on={capabilities.createEvent} auto={capabilities.autoCreateEvent} onToggle={() => toggleCap('createEvent')} onAuto={() => toggleCap('autoCreateEvent')} />
              <CapRow label="Delete events" desc="Remove calendar events" on={capabilities.deleteEvent} auto={false} onToggle={() => toggleCap('deleteEvent')} onAuto={() => {}} risk />
            </div>
          )}
        </div>

        {/* Others — coming soon */}
        {[
          { name: 'Notion', icon: '📝', desc: 'Sync notes and docs' },
          { name: 'Slack', icon: '💬', desc: 'Messages' },
          { name: 'GitHub', icon: '🐙', desc: 'Repos & PRs' },
          { name: 'Spotify', icon: '🎵', desc: 'Music' },
          { name: 'WhatsApp', icon: '📱', desc: 'Messages' },
        ].map(i => (
          <div key={i.name} className="flex items-center justify-between p-3 border border-[var(--border)] rounded-lg">
            <div className="flex items-center gap-3">
              <span className="text-xl">{i.icon}</span>
              <div>
                <p className="text-sm font-medium">{i.name}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">{i.desc}</p>
              </div>
            </div>
            <span className="text-[10px] px-2.5 py-1 rounded-full font-medium bg-[var(--muted)] text-[var(--muted-foreground)]">Soon</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function CapRow({ label, desc, on, auto, onToggle, onAuto, risk }: { label: string; desc: string; on: boolean; auto: boolean; onToggle: () => void; onAuto: () => void; risk?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-[12px] font-medium">{label}</p>
          {risk && <span className="text-[8px] px-1 bg-red-500/10 text-red-400 rounded">Risk</span>}
        </div>
        <p className="text-[9px] text-[var(--muted-foreground)]">{desc}</p>
      </div>
      <div className="flex gap-4 shrink-0">
        <MiniToggle on={on} onToggle={onToggle} />
        <MiniToggle on={auto} onToggle={onAuto} color="purple" />
      </div>
    </div>
  );
}

function MiniToggle({ on, onToggle, color = 'violet' }: { on: boolean; onToggle: () => void; color?: string }) {
  return (
    <button onClick={onToggle} className={`w-7 h-3.5 rounded-full transition-colors ${on ? (color === 'purple' ? 'bg-purple-500' : 'bg-violet-500') : 'bg-[var(--border)]'}`}>
      <span className={`block w-3 h-3 rounded-full bg-white shadow-sm transition-transform ml-0.5 ${on ? 'translate-x-3.5' : ''}`} />
    </button>
  );
}

function ScheduleTab() {
  return (<>
    <Card title="Timezone & Hours" desc="When Aura is active">
      <Setting label="Timezone"><Sel options={['Africa/Accra (GMT)', 'America/New_York (EST)', 'Europe/London (GMT)', 'Asia/Tokyo (JST)']} /></Setting>
      <Setting label="Morning briefing"><input type="time" defaultValue="08:00" className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" /></Setting>
      <Setting label="Evening check-in"><input type="time" defaultValue="21:00" className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" /></Setting>
    </Card>
    <Card title="Quiet Mode" desc="No proactive actions during these hours">
      <Setting label="Enable quiet mode"><Toggle /></Setting>
      <Setting label="Quiet from"><input type="time" defaultValue="23:00" className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" /></Setting>
      <Setting label="Quiet until"><input type="time" defaultValue="07:00" className="px-2 py-1 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]" /></Setting>
    </Card>
  </>);
}

function NotificationsTab() {
  return (
    <Card title="Notifications" desc="How Aura alerts you">
      <Setting label="In-app notifications"><Toggle on /></Setting>
      <Setting label="Email digest"><Toggle /></Setting>
      <Setting label="Notify on autonomous actions"><Toggle on /></Setting>
      <Setting label="Notify on approvals needed"><Toggle on /></Setting>
      <Setting label="Notify on errors"><Toggle on /></Setting>
    </Card>
  );
}

function RulesTab() {
  const [rules, setRules] = useState<string[]>([]);
  const [newRule, setNewRule] = useState('');

  const addRule = () => {
    if (!newRule.trim()) return;
    setRules([...rules, newRule.trim()]);
    setNewRule('');
  };

  return (
    <Card title="Standing Rules" desc="Rules Aura always follows. You can also tell her rules in chat.">
      <div className="flex gap-2">
        <input value={newRule} onChange={e => setNewRule(e.target.value)} onKeyDown={e => e.key === 'Enter' && addRule()} placeholder='"Never delete emails from my boss"' className="flex-1 px-3 py-2 text-sm border border-[var(--border)] rounded-lg bg-[var(--background)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-violet-500" />
        <button onClick={addRule} disabled={!newRule.trim()} className="px-3 py-2 text-xs font-medium bg-violet-600 text-white rounded-lg hover:bg-violet-500 disabled:opacity-40">Add</button>
      </div>
      {rules.length === 0 ? (
        <p className="text-xs text-[var(--muted-foreground)] text-center py-3">No rules yet. Add rules Aura should always follow.</p>
      ) : (
        <div className="space-y-1.5 mt-2">
          {rules.map((rule, i) => (
            <div key={i} className="flex items-center gap-2 p-2.5 border border-[var(--border)] rounded-lg">
              <p className="flex-1 text-xs">{rule}</p>
              <button onClick={() => setRules(rules.filter((_, j) => j !== i))} className="text-[var(--muted-foreground)] hover:text-red-400 text-xs">✕</button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function PrivacyTab() {
  return (<>
    <Card title="Data Storage" desc="What Aura stores">
      <Setting label="Store conversations"><Toggle on /></Setting>
      <Setting label="Store memories (facts)"><Toggle on /></Setting>
      <Setting label="Data retention (days, 0=forever)"><NumInput defaultValue={0} /></Setting>
    </Card>
    <Card title="Your Data" desc="Export or delete">
      <button className="w-full py-2.5 text-sm font-medium border border-[var(--border)] rounded-lg hover:bg-[var(--muted)]/50">📥 Export all data</button>
      <button className="w-full py-2.5 text-sm font-medium border border-red-500/30 text-red-400 rounded-lg hover:bg-red-500/5">🗑️ Delete all data</button>
    </Card>
  </>);
}

function LimitsTab() {
  return (
    <Card title="Usage Limits" desc="Prevent runaway autonomous actions">
      <Setting label="Daily action limit"><NumInput defaultValue={50} /></Setting>
      <Setting label="Monthly token budget"><NumInput defaultValue={1000000} /></Setting>
      <Setting label="Pause on limit hit"><Toggle on /></Setting>
    </Card>
  );
}

// ─── Shared ──────────────────────────────────────────────

function Card({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return <div className="border border-[var(--border)] rounded-xl p-4 space-y-3"><div><p className="text-sm font-semibold">{title}</p><p className="text-[11px] text-[var(--muted-foreground)]">{desc}</p></div>{children}</div>;
}

function Setting({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-1"><p className="text-[13px] font-medium flex-1">{label}</p>{children}</div>;
}

function Toggle({ on = false }: { on?: boolean }) {
  const [v, setV] = useState(on);
  return <button onClick={() => setV(!v)} className={`shrink-0 w-9 h-5 rounded-full transition-colors ${v ? 'bg-violet-500' : 'bg-[var(--border)]'}`}><span className={`block w-4 h-4 rounded-full bg-white shadow-sm transition-transform ml-0.5 ${v ? 'translate-x-4' : ''}`}/></button>;
}

function Sel({ options }: { options: string[] }) {
  return <select className="px-2 py-1.5 text-xs border border-[var(--border)] rounded-lg bg-[var(--background)]">{options.map(o => <option key={o}>{o}</option>)}</select>;
}

function NumInput({ defaultValue, min, max, step }: { defaultValue: number; min?: number; max?: number; step?: number }) {
  return <input type="number" defaultValue={defaultValue} min={min} max={max} step={step} className="w-20 px-2 py-1 text-xs text-center border border-[var(--border)] rounded-lg bg-[var(--background)]" />;
}
