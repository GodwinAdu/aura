'use client';

import { useState } from 'react';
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
  const integrations = [
    { name: 'Google (Gmail + Calendar)', icon: '🔗', status: 'connect', desc: 'Read emails, send replies, manage calendar', href: '/api/auth/google' },
    { name: 'Notion', icon: '📝', status: 'soon', desc: 'Sync notes and docs' },
    { name: 'Slack', icon: '💬', status: 'soon', desc: 'Messages' },
    { name: 'GitHub', icon: '🐙', status: 'soon', desc: 'Repos & PRs' },
    { name: 'Spotify', icon: '🎵', status: 'soon', desc: 'Music' },
    { name: 'WhatsApp', icon: '📱', status: 'soon', desc: 'Messages' },
    { name: 'Bank Account', icon: '🏦', status: 'soon', desc: 'Finances' },
  ];
  return (
    <Card title="Integrations" desc="Connect services so Aura can act on your behalf">
      <div className="space-y-2">
        {integrations.map(i => (
          <div key={i.name} className="flex items-center justify-between p-3 border border-[var(--border)] rounded-lg">
            <div className="flex items-center gap-3">
              <span className="text-xl">{i.icon}</span>
              <div>
                <p className="text-sm font-medium">{i.name}</p>
                <p className="text-[10px] text-[var(--muted-foreground)]">{i.desc}</p>
              </div>
            </div>
            {i.status === 'connect' ? (
              <a href={i.href} className="text-[10px] px-2.5 py-1 rounded-full font-medium bg-violet-500/10 text-violet-400 hover:bg-violet-500/20">
                Connect
              </a>
            ) : (
              <span className="text-[10px] px-2.5 py-1 rounded-full font-medium bg-[var(--muted)] text-[var(--muted-foreground)]">Soon</span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 p-3 border border-[var(--border)] rounded-lg bg-[var(--muted)]/30">
        <p className="text-xs text-[var(--muted-foreground)]">
          <strong>Email permissions:</strong> When connected, Aura can read your inbox, send emails on your behalf, and organize messages. You control what she&apos;s allowed to do in the Rules tab.
        </p>
      </div>
    </Card>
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
