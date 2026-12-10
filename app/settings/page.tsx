'use client';

import { useState, useEffect, useCallback, useId } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, SettingsIcon, CheckIcon, SunIcon, MoonIcon, MonitorIcon } from '../components/icons';
import { Card, Button, Toggle, Badge, Modal } from '../components/ui';
import { useTheme } from '../components/theme-provider';

export default function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, any> | null>(null);
  const [activeTab, setActiveTab] = useState('general');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<{ connected: boolean; email?: string; features?: string[] } | null>(null);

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

  if (!settings) {
    return (
      <div className="flex items-center justify-center h-[100dvh]">
        <div className="w-8 h-8 border-2 border-violet-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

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
      {/* Header */}
      <header className="shrink-0 glass border-b border-[var(--border)]/50 px-4 pt-4 pb-3 sticky top-0 z-10">
        <div className="flex items-center justify-between mb-4">
          <Link href="/chat" className="flex items-center gap-2 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors">
            <ArrowLeftIcon size={16} />
            <span>Back</span>
          </Link>
          <div className="flex items-center gap-2">
            <SettingsIcon size={20} />
            <h1 className="text-lg font-bold">Settings</h1>
            {saved && (
              <Badge variant="success" className="animate-scale-in">
                <CheckIcon size={10} /> Saved
              </Badge>
            )}
            {saving && (
              <Badge variant="default" className="animate-pulse-soft">
                Saving...
              </Badge>
            )}
          </div>
          <button
            onClick={async () => { await fetch('/api/session', { method: 'DELETE' }); window.location.assign('/login'); }}
            className="text-sm text-[var(--muted-foreground)] hover:text-red-400 transition-colors"
          >
            Sign out
          </button>
        </div>

        {/* Tab navigation */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`
                flex items-center gap-1.5 px-3 py-2 rounded-xl
                text-xs font-medium whitespace-nowrap
                transition-all duration-200
                ${activeTab === tab.id
                  ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg shadow-violet-500/25'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50 hover:text-[var(--foreground)]'
                }
              `}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-4 py-5 scrollbar-thin">
        <div className="max-w-2xl mx-auto space-y-5 animate-fade-in">
          {activeTab === 'general' && <GeneralTab s={settings} u={update} />}
          {activeTab === 'integrations' && <IntegrationsTab s={settings} u={update} google={googleStatus} />}
          {activeTab === 'schedule' && <ScheduleTab s={settings} u={update} />}
          {activeTab === 'notifications' && <NotificationsTab s={settings} u={update} />}
          {activeTab === 'rules' && <RulesTab />}
          {activeTab === 'privacy' && <PrivacyTab s={settings} u={update} />}
          {activeTab === 'limits' && <LimitsTab s={settings} u={update} />}
        </div>
      </div>
    </div>
  );
}

// ─── Start over ─────────────────────────────────────────

/** "Delete all data": asks for the password and the word RESET, then deletes everything Aura knows */
function ResetAura() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [alsoSettings, setAlsoSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPassword('');
    setConfirmText('');
    setAlsoSettings(false);
    setError('');
  };

  const reset = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, confirm: confirmText, settings: alsoSettings, connections: alsoSettings }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'The reset failed.');
        setBusy(false);
        return;
      }
      window.location.href = '/chat';
    } catch {
      setError("Aura couldn't be reached. Try again.");
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="danger" className="w-full justify-center mt-3" onClick={() => setOpen(true)}>
        🗑️ Delete all data
      </Button>
      <Modal open={open} onClose={close} title="Start over?">
        <div className="space-y-4 text-sm">
          <p>This deletes everything Aura knows and has saved: your chats, memories, habits, goals, money, contacts, documents, reminders, and drafts. It can&apos;t be undone, so export your data first if you might want it.</p>
          <label htmlFor="reset-also-settings" className="flex items-start gap-2 cursor-pointer">
            <input id="reset-also-settings" type="checkbox" checked={alsoSettings} onChange={e => setAlsoSettings(e.target.checked)} className="mt-1" />
            <span>Also reset my settings and disconnect Google and notifications</span>
          </label>
          <div className="space-y-1.5">
            <label htmlFor="reset-password" className="text-xs font-medium">Your password</label>
            <input id="reset-password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}
              className="w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-red-500/40" />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="reset-confirm" className="text-xs font-medium">Type RESET to confirm</label>
            <input id="reset-confirm" value={confirmText} onChange={e => setConfirmText(e.target.value)} autoComplete="off"
              className="w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-red-500/40" />
          </div>
          {error && <p className="text-xs text-red-500">{error}</p>}
          <div className="flex gap-2">
            <Button variant="danger" className="flex-1 justify-center" onClick={reset} disabled={busy || !password || confirmText !== 'RESET'}>
              {busy ? 'Deleting…' : 'Delete everything'}
            </Button>
            <Button variant="secondary" className="flex-1 justify-center" onClick={close} disabled={busy}>Cancel</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

// ─── Tab Content Components ────────────────────────────

function GeneralTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  const { theme, setTheme } = useTheme();
  
  return (
    <>
      <SettingsCard title="Accessibility" description="For anyone who prefers listening to reading, including people who can't see the screen. You can also just tell Aura: “turn on voice mode”.">
        <SettingsRow label="Voice-first: Aura reads everything aloud">
          <Toggle checked={s.voiceFirst === true} onChange={v=>u('voiceFirst',v)} label="Voice-first: Aura reads everything aloud" />
        </SettingsRow>
        <p className="text-xs text-[var(--muted-foreground)] -mt-1 mb-2">
          Replies and Aura&apos;s own messages are spoken, written to be easy to listen to, and the chat shows one big
          Talk button (or press Alt+T). Say &quot;repeat that&quot; to hear the last reply again, or &quot;goodbye&quot; to stop.
          Press Escape to interrupt. Voice notes on WhatsApp get voice replies.
        </p>
        <SettingsRow label="Speaking speed">
          <Select value={String(s.voiceSpeed ?? 1)} options={[['0.85','Slower'],['1','Normal'],['1.25','A bit faster'],['1.5','Fast'],['2','Very fast']]} onChange={v=>u('voiceSpeed',Number(v))} />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard title="Appearance" description="Customize how Aura looks">
        <SettingsRow label="Theme">
          <ThemeToggle theme={theme} setTheme={setTheme} />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard title="Agent Behavior" description="How Aura responds and acts">
        <SettingsRow label="Response style">
          <Select value={s.responseStyle} options={[['casual','Casual & friendly'],['professional','Professional'],['concise','Concise']]} onChange={v=>u('responseStyle',v)} />
        </SettingsRow>
        <SettingsRow label="Proactive suggestions">
          <Toggle checked={s.proactiveSuggestions} onChange={v=>u('proactiveSuggestions',v)} />
        </SettingsRow>
        <SettingsRow label="Learn about me from our chats">
          <Toggle checked={s.learnFromChats !== false} onChange={v=>u('learnFromChats',v)} />
        </SettingsRow>
        <SettingsRow label="Confirm before risky actions">
          <Toggle checked={s.confirmDestructive} onChange={v=>u('confirmDestructive',v)} />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard title="Autonomous Mode" description="Let Aura act without asking">
        <SettingsRow label="Enable autonomous mode">
          <Toggle checked={s.autonomousMode} onChange={v=>u('autonomousMode',v)} />
        </SettingsRow>
        <SettingsRow label="Max actions per day">
          <NumberInput value={s.maxDailyActions} onChange={v=>u('maxDailyActions',v)} />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard title="Model" description="AI model configuration">
        <SettingsRow label="Model">
          <Select value={s.model} options={[['gpt-4o','GPT-4o'],['gpt-4o-mini','GPT-4o-mini']]} onChange={v=>u('model',v)} />
        </SettingsRow>
      </SettingsCard>
    </>
  );
}

function IntegrationsTab({ s, u, google }: { s: Record<string, any>; u: (k: string, v: any) => void; google: any }) {
  return (
    <div className="space-y-4">
      {/* Google */}
      <IntegrationCard
        icon="🔗"
        name="Google"
        description="Gmail, Calendar, Tasks, Contacts, Drive"
        status={google?.needsReconnect ? `${google.email} · sign-in expired, reconnect to keep using Google` : google?.connected ? `${google.email}` : 'Not connected'}
        connected={google?.connected && !google?.needsReconnect}
        connectUrl="/api/auth/google"
        connectLabel={google?.needsReconnect ? 'Reconnect' : undefined}
      >
        {google?.connected && (
          <>
            <CapabilityGroup title="📧 Gmail">
              <CapRow label="Read inbox" desc="View and search emails" on={s.google_readInbox} auto={s.google_autoReadInbox} onOn={()=>u('google_readInbox',!s.google_readInbox)} onAuto={()=>u('google_autoReadInbox',!s.google_autoReadInbox)} />
              <CapRow label="Send & reply emails" desc="Send new emails and replies" on={s.google_sendEmail} auto={s.google_autoSendEmail} onOn={()=>u('google_sendEmail',!s.google_sendEmail)} onAuto={()=>u('google_autoSendEmail',!s.google_autoSendEmail)} risk />
              <CapRow label="Archive & organize" desc="Archive, star, label, mark read/unread" on={s.google_archiveEmail} auto={s.google_autoArchive} onOn={()=>u('google_archiveEmail',!s.google_archiveEmail)} onAuto={()=>u('google_autoArchive',!s.google_autoArchive)} />
              <CapRow label="Delete emails" desc="Trash, permanently delete" on={s.google_deleteEmail} auto={s.google_autoDeleteEmail} onOn={()=>u('google_deleteEmail',!s.google_deleteEmail)} onAuto={()=>u('google_autoDeleteEmail',!s.google_autoDeleteEmail)} risk />
              {s.google_deleteEmail && !google?.features?.includes('fullMail') && (
                <p className="text-[10px] text-amber-500 -mt-1 mb-1">
                  Deleting moves email to Trash. To delete permanently, Google needs full Gmail access. <a href="/api/auth/google?add=fullMail" className="underline font-medium">Allow in Google</a>
                </p>
              )}
            </CapabilityGroup>
            <CapabilityGroup title="📅 Calendar">
              <CapRow label="Read calendar" desc="View schedule and events" on={s.google_readCalendar} auto={false} onOn={()=>u('google_readCalendar',!s.google_readCalendar)} onAuto={null} />
              <CapRow label="Create events" desc="Add new events to calendar" on={s.google_createEvent} auto={s.google_autoCreateEvent} onOn={()=>u('google_createEvent',!s.google_createEvent)} onAuto={()=>u('google_autoCreateEvent',!s.google_autoCreateEvent)} />
              <CapRow label="Delete events" desc="Remove events from calendar" on={s.google_deleteEvent} auto={s.google_autoDeleteEvent} onOn={()=>u('google_deleteEvent',!s.google_deleteEvent)} onAuto={()=>u('google_autoDeleteEvent',!s.google_autoDeleteEvent)} risk />
            </CapabilityGroup>
            <CapabilityGroup title="➕ More from Google">
              {([
                ['tasks', 'google_tasks', 'Tasks', 'Read and manage your Google Tasks'],
                ['contacts', 'google_contacts', 'Contacts', 'Look up and update your Google Contacts'],
                ['drive', 'google_drive', 'Drive', 'Find, read, and create files in Google Drive'],
              ] as const).map(([feature, key, label, desc]) => (
                <div key={feature}>
                  <CapRow label={label} desc={desc} on={s[key] === true} auto={false} onOn={()=>u(key, s[key] !== true)} onAuto={null} />
                  {s[key] === true && !google?.features?.includes(feature) && (
                    <p className="text-[10px] text-amber-500 -mt-1 mb-1">
                      Google hasn&apos;t allowed this yet. <a href={`/api/auth/google?add=${feature}`} className="underline font-medium">Allow in Google</a>
                    </p>
                  )}
                </div>
              ))}
            </CapabilityGroup>
          </>
        )}
      </IntegrationCard>

      {/* GitHub */}
      <IntegrationCard icon="🐙" name="GitHub" description="Repositories & Issues" status={s.github_readRepos !== undefined ? 'Configured' : 'Not connected'} connected={s.github_readRepos !== undefined} badge="Token">
        <CapabilityGroup title="">
          <CapRow label="Read repos" desc="View repositories and code" on={s.github_readRepos} auto={false} onOn={()=>u('github_readRepos',!s.github_readRepos)} onAuto={null} />
          <CapRow label="Write repos" desc="Create issues, PRs, commits" on={s.github_writeRepos} auto={false} onOn={()=>u('github_writeRepos',!s.github_writeRepos)} onAuto={null} risk />
          <CapRow label="Manage issues" desc="Create, close, label issues" on={s.github_manageIssues} auto={false} onOn={()=>u('github_manageIssues',!s.github_manageIssues)} onAuto={null} />
        </CapabilityGroup>
      </IntegrationCard>

      {/* Notion */}
      <IntegrationCard icon="📝" name="Notion" description="Pages & Databases" status={s.notion_read !== undefined ? 'Configured' : 'Not connected'} connected={s.notion_read !== undefined} badge="Token">
        <CapabilityGroup title="">
          <CapRow label="Read pages & databases" desc="Search, view pages, query databases" on={s.notion_read} auto={false} onOn={()=>u('notion_read',!s.notion_read)} onAuto={null} />
          <CapRow label="Write & create" desc="Create pages, update content, add blocks" on={s.notion_write} auto={false} onOn={()=>u('notion_write',!s.notion_write)} onAuto={null} risk />
        </CapabilityGroup>
      </IntegrationCard>

      {/* Slack */}
      <IntegrationCard icon="💬" name="Slack" description="Messages & Channels" status={s.slack_read !== undefined ? 'Configured' : 'Not connected'} connected={s.slack_read !== undefined} badge="Token">
        <CapabilityGroup title="">
          <CapRow label="Read channels & messages" desc="View channels, messages, threads" on={s.slack_read} auto={false} onOn={()=>u('slack_read',!s.slack_read)} onAuto={null} />
          <CapRow label="Write & react" desc="Set status, add reactions" on={s.slack_write} auto={false} onOn={()=>u('slack_write',!s.slack_write)} onAuto={null} />
          <CapRow label="Send messages" desc="Post to channels and DMs" on={s.slack_sendMessage} auto={false} onOn={()=>u('slack_sendMessage',!s.slack_sendMessage)} onAuto={null} risk />
        </CapabilityGroup>
      </IntegrationCard>

      {/* WhatsApp */}
      <IntegrationCard icon="📱" name="WhatsApp" description="Messages & Contacts" status={s.whatsapp_read !== undefined ? 'Configured' : 'Not connected'} connected={s.whatsapp_read !== undefined} badge="Token">
        <CapabilityGroup title="">
          <CapRow label="Read messages" desc="View incoming messages and contacts" on={s.whatsapp_read} auto={false} onOn={()=>u('whatsapp_read',!s.whatsapp_read)} onAuto={null} />
          <CapRow label="Send messages" desc="Send texts, media, and templates" on={s.whatsapp_send} auto={false} onOn={()=>u('whatsapp_send',!s.whatsapp_send)} onAuto={null} risk />
        </CapabilityGroup>
        <CapabilityGroup title="Talk to Aura on WhatsApp">
          <WhatsAppNumber value={String(s.whatsappNumber ?? '')} onSave={v => u('whatsappNumber', v)} />
          <CapRow label="Send Aura's messages here too" desc="Check-ins, briefings and reminders also arrive on WhatsApp (for 24 hours after your last message there: WhatsApp's rule)" on={s.whatsappMirror !== false} auto={false} onOn={()=>u('whatsappMirror', s.whatsappMirror === false)} onAuto={null} />
        </CapabilityGroup>
      </IntegrationCard>

      {/* Coming soon */}
      {['Telegram 📱', 'Linear 📐', 'Discord 🎮'].map(n => (
        <div key={n} className="flex items-center justify-between p-4 rounded-2xl border border-[var(--border)] opacity-50">
          <p className="text-sm font-medium">{n}</p>
          <Badge variant="default">Coming Soon</Badge>
        </div>
      ))}
    </div>
  );
}

function ScheduleTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (
    <>
      <SettingsCard title="Schedule" description="When Aura is active and sends messages">
        <SettingsRow label="Timezone">
          <Select value={s.timezone} options={timeZoneOptions(s.timezone)} onChange={v=>u('timezone',v)} />
        </SettingsRow>
        <SettingsRow label="Morning briefing">
          <TimeInput value={s.morningBriefing} onChange={v=>u('morningBriefing',v)} />
        </SettingsRow>
        <SettingsRow label="Evening check-in">
          <TimeInput value={s.eveningCheckin} onChange={v=>u('eveningCheckin',v)} />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard title="Check-ins through the day" description="At each of these times Aura asks one gentle question about the part of your day you haven't told it about yet, and keeps what you share in your day journal (Memory page). It skips a check-in when you've just been chatting and during quiet hours, and waits for you after two unanswered ones.">
        <SettingsRow label="Ask about my day">
          <Toggle checked={s.dayCheckinsEnabled !== false} onChange={v=>u('dayCheckinsEnabled',v)} />
        </SettingsRow>
        {s.dayCheckinsEnabled !== false && (() => {
          const times = checkinTimes(s.dayCheckinTimes);
          const save = (next: string[]) => u('dayCheckinTimes', next.filter(Boolean).sort().join(', '));
          return (
            <>
              {times.map((time, i) => (
                <SettingsRow key={`${i}-${time}`} label={`Check-in ${i + 1}`}>
                  <div className="flex items-center gap-2">
                    <TimeInput value={time} onChange={v => save(times.map((t, j) => (j === i ? v : t)))} />
                    <button
                      onClick={() => save(times.filter((_, j) => j !== i))}
                      className="px-2 py-1 rounded-lg text-xs text-[var(--muted-foreground)] hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      aria-label="Remove this check-in"
                    >
                      Remove
                    </button>
                  </div>
                </SettingsRow>
              ))}
              {times.length < 8 && (
                <SettingsRow label="">
                  <button
                    onClick={() => save([...times, nextCheckinTime(times)])}
                    className="px-3 py-1.5 rounded-lg text-xs text-violet-400 hover:bg-violet-500/10 transition-colors"
                  >
                    + Add a check-in
                  </button>
                </SettingsRow>
              )}
            </>
          );
        })()}
      </SettingsCard>

      <SettingsCard title="Quiet Mode" description="No proactive messages during these hours">
        <SettingsRow label="Enable quiet mode">
          <Toggle checked={s.quietModeEnabled} onChange={v=>u('quietModeEnabled',v)} />
        </SettingsRow>
        {s.quietModeEnabled && (
          <>
            <SettingsRow label="From">
              <TimeInput value={s.quietModeStart} onChange={v=>u('quietModeStart',v)} />
            </SettingsRow>
            <SettingsRow label="Until">
              <TimeInput value={s.quietModeEnd} onChange={v=>u('quietModeEnd',v)} />
            </SettingsRow>
          </>
        )}
      </SettingsCard>
    </>
  );
}

function NotificationsTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (
    <SettingsCard title="Notifications" description="How Aura alerts you">
      <SettingsRow label="In-app notifications"><Toggle checked={s.notifyInApp} onChange={v=>u('notifyInApp',v)} /></SettingsRow>
      <SettingsRow label="Email notifications"><Toggle checked={s.notifyEmail} onChange={v=>u('notifyEmail',v)} /></SettingsRow>
      <SettingsRow label="Notify on actions taken"><Toggle checked={s.notifyOnAction} onChange={v=>u('notifyOnAction',v)} /></SettingsRow>
      <SettingsRow label="Notify on approvals needed"><Toggle checked={s.notifyOnApproval} onChange={v=>u('notifyOnApproval',v)} /></SettingsRow>
      <SettingsRow label="Notify on errors"><Toggle checked={s.notifyOnError} onChange={v=>u('notifyOnError',v)} /></SettingsRow>
    </SettingsCard>
  );
}

function RulesTab() {
  const [rules, setRules] = useState<string[]>([]);
  const [newRule, setNewRule] = useState('');

  const add = () => { if (!newRule.trim()) return; setRules([...rules, newRule.trim()]); setNewRule(''); };
  const remove = (i: number) => setRules(rules.filter((_, j) => j !== i));

  return (
    <SettingsCard title="Standing Rules" description="Rules Aura ALWAYS follows. These override default behavior.">
      <div className="flex gap-2">
        <input
          value={newRule}
          onChange={e => setNewRule(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && add()}
          placeholder='"Never send emails without asking me first"'
          className="
            flex-1 px-4 py-3 text-sm rounded-xl
            border border-[var(--border)] bg-[var(--muted)]/30
            placeholder:text-[var(--muted-foreground)]
            focus:outline-none focus:border-violet-500/50 focus:ring-2 focus:ring-violet-500/10
          "
        />
        <Button onClick={add} disabled={!newRule.trim()}>Add</Button>
      </div>
      {rules.length === 0 ? (
        <p className="text-sm text-[var(--muted-foreground)] text-center py-6">
          No rules yet. Example: &quot;Always ask before sending emails&quot;
        </p>
      ) : (
        <div className="space-y-2 mt-3">
          {rules.map((r, i) => (
            <div key={i} className="flex items-center gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--muted)]/20">
              <p className="flex-1 text-sm">{r}</p>
              <button onClick={() => remove(i)} className="text-[var(--muted-foreground)] hover:text-red-400 transition-colors">✕</button>
            </div>
          ))}
        </div>
      )}
    </SettingsCard>
  );
}

function PrivacyTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (
    <>
      <SettingsCard title="Data Storage" description="What Aura stores">
        <SettingsRow label="Store conversations"><Toggle checked={s.storeConversations} onChange={v=>u('storeConversations',v)} /></SettingsRow>
        <SettingsRow label="Store memories (facts)"><Toggle checked={s.storeMemories} onChange={v=>u('storeMemories',v)} /></SettingsRow>
        <SettingsRow label="Retention (days, 0=forever)"><NumberInput value={s.dataRetentionDays} onChange={v=>u('dataRetentionDays',v)} /></SettingsRow>
      </SettingsCard>

      <SettingsCard title="Your Data" description="Download everything, or start over">
        <a href="/api/export" download>
          <Button variant="secondary" className="w-full justify-center">
            📥 Export all data
          </Button>
        </a>
        <ResetAura />
      </SettingsCard>
    </>
  );
}

function LimitsTab({ s, u }: { s: Record<string, any>; u: (k: string, v: any) => void }) {
  return (
    <SettingsCard title="Usage Limits" description="Prevent runaway actions">
      <SettingsRow label="Daily action limit"><NumberInput value={s.dailyActionLimit} onChange={v=>u('dailyActionLimit',v)} /></SettingsRow>
      <SettingsRow label="Monthly token budget"><NumberInput value={s.monthlyTokenBudget} onChange={v=>u('monthlyTokenBudget',v)} /></SettingsRow>
      <SettingsRow label="Pause on limit hit"><Toggle checked={s.pauseOnLimit} onChange={v=>u('pauseOnLimit',v)} /></SettingsRow>
    </SettingsCard>
  );
}

// ─── Shared Components ─────────────────────────────────

function SettingsCard({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-[var(--muted-foreground)]">{description}</p>
      </div>
      {children}
    </Card>
  );
}

/** A setting with its control; the label names the control for screen readers */
function SettingsRow({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex items-center justify-between gap-4 py-2">
      <p id={id} className="text-[13px] font-medium">{label}</p>
      {children}
    </div>
  );
}

function Select({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className="
        px-3 py-2 text-xs rounded-lg
        border border-[var(--border)] bg-[var(--muted)]/30
        focus:outline-none focus:border-violet-500/50
      "
    >
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function NumberInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <input
      type="number"
      value={value}
      onChange={e => onChange(parseInt(e.target.value) || 0)}
      className="
        w-20 px-3 py-2 text-xs text-center rounded-lg
        border border-[var(--border)] bg-[var(--muted)]/30
        focus:outline-none focus:border-violet-500/50
      "
    />
  );
}

/** The user's own WhatsApp number: messages from it are answered by Aura. Saved when the field loses focus */
function WhatsAppNumber({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const save = () => {
    const digits = draft.replace(/\D/g, '').replace(/^00/, '');
    if (digits !== value) onSave(digits);
    setDraft(digits);
  };
  return (
    <div className="py-3">
      <p className="text-sm font-medium">Your WhatsApp number</p>
      <p className="text-xs text-[var(--muted-foreground)] mt-0.5 mb-2">
        With country code. Messages and voice notes from this number go to Aura; nobody else&apos;s do.
      </p>
      <input
        type="tel"
        inputMode="tel"
        value={draft}
        onChange={e => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        placeholder="233 24 123 4567"
        className="
          w-full max-w-xs px-3 py-2 text-sm rounded-lg
          border border-[var(--border)] bg-[var(--muted)]/30
          focus:outline-none focus:border-violet-500/50
        "
      />
    </div>
  );
}

/** The day check-in times from the saved "HH:MM, HH:MM, ...", in order */
function checkinTimes(value: unknown): string[] {
  return String(value ?? '').split(/[,\s]+/).filter(t => /^\d{1,2}:\d{2}$/.test(t)).map(t => t.padStart(5, '0')).sort().slice(0, 8);
}

/** A sensible time for a new check-in: 2 hours after the last one (capped at 21:00), or 10:00 */
function nextCheckinTime(times: string[]): string {
  const last = times.at(-1);
  if (!last) return '10:00';
  const [h, m] = last.split(':').map(Number);
  const next = Math.min(21, h + 2);
  return `${String(next).padStart(2, '0')}:${String(next === 21 ? 0 : m).padStart(2, '0')}`;
}

/** Every time zone the browser knows, with the current one first if it's unusual */
function timeZoneOptions(current: string): [string, string][] {
  const zones: string[] = typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : ['Africa/Accra', 'Africa/Lagos', 'Europe/London', 'America/New_York', 'Asia/Tokyo'];
  const list = current && !zones.includes(current) ? [current, ...zones] : zones;
  return list.map(z => [z, z.replace(/_/g, ' ')]);
}

function TimeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      type="time"
      value={value}
      onChange={e => onChange(e.target.value)}
      className="
        px-3 py-2 text-xs rounded-lg
        border border-[var(--border)] bg-[var(--muted)]/30
        focus:outline-none focus:border-violet-500/50
      "
    />
  );
}

function ThemeToggle({ theme, setTheme }: { theme: string; setTheme: (t: 'light' | 'dark' | 'system') => void }) {
  const options: { value: 'light' | 'dark' | 'system'; icon: React.ReactNode; label: string }[] = [
    { value: 'light', icon: <SunIcon size={14} />, label: 'Light' },
    { value: 'dark', icon: <MoonIcon size={14} />, label: 'Dark' },
    { value: 'system', icon: <MonitorIcon size={14} />, label: 'System' },
  ];

  return (
    <div className="flex rounded-xl border border-[var(--border)] p-1 gap-1">
      {options.map(opt => (
        <button
          key={opt.value}
          onClick={() => setTheme(opt.value)}
          className={`
            flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium
            transition-all duration-200
            ${theme === opt.value
              ? 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-md'
              : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50'
            }
          `}
        >
          {opt.icon}
          <span className="hidden sm:inline">{opt.label}</span>
        </button>
      ))}
    </div>
  );
}

function IntegrationCard({ icon, name, description, status, connected, connectUrl, connectLabel, badge, children }: {
  icon: string; name: string; description: string; status: string; connected?: boolean; connectUrl?: string; connectLabel?: string; badge?: string; children?: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between p-4">
        <div className="flex items-center gap-3">
          <span className="text-2xl">{icon}</span>
          <div>
            <p className="text-sm font-semibold">{name}</p>
            <p className="text-[11px] text-[var(--muted-foreground)]">{description}</p>
            <p className="text-[10px] text-[var(--muted-foreground)]">{status}</p>
          </div>
        </div>
        {connected ? (
          <Badge variant="success">✓ Active</Badge>
        ) : badge ? (
          <Badge variant="success">{badge}</Badge>
        ) : connectUrl ? (
          <a href={connectUrl}>
            <Button size="sm">{connectLabel ?? 'Connect'}</Button>
          </a>
        ) : null}
      </div>
      {children && connected && (
        <div className="border-t border-[var(--border)] p-4 space-y-4 bg-[var(--muted)]/20">
          {children}
        </div>
      )}
    </Card>
  );
}

function CapabilityGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      {title && (
        <div className="flex items-center justify-between mb-2">
          <p className="text-[10px] font-semibold text-[var(--muted-foreground)] uppercase tracking-wide">{title}</p>
          <div className="flex gap-6 text-[8px] text-[var(--muted-foreground)]"><span>Allow</span><span>Auto</span></div>
        </div>
      )}
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function CapRow({ label, desc, on, auto, onOn, onAuto, risk }: {
  label: string; desc: string; on: boolean; auto: boolean; onOn: () => void; onAuto: (() => void) | null; risk?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-[11px] font-medium">{label}</p>
          {risk && <Badge variant="error">Risk</Badge>}
        </div>
        <p className="text-[9px] text-[var(--muted-foreground)]">{desc}</p>
      </div>
      <div className="flex gap-4 shrink-0">
        <Toggle checked={on} onChange={onOn} size="sm" label={label} />
        {onAuto ? (
          <Toggle checked={auto} onChange={onAuto} size="sm" label={`${label} without asking`} />
        ) : (
          <div className="w-8 h-4 rounded-full bg-[var(--border)]/30 opacity-30 cursor-not-allowed" />
        )}
      </div>
    </div>
  );
}
