'use client';

import Link from 'next/link';

export default function AutomationsPage() {
  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold">Automations ⚙️</h1>
          <p className="text-[var(--muted-foreground)] mt-1">Things Aura handles automatically — bills, reminders, check-ins, maintenance.</p>
        </div>

        {/* Active Automations */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Active Automations</h2>
          <div className="border border-dashed border-[var(--border)] rounded-xl p-8 text-center">
            <p className="text-3xl mb-3">⚙️</p>
            <p className="font-medium">No automations running</p>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 max-w-sm mx-auto">
              Set up recurring tasks that Aura handles for you: bill reminders, subscription tracking, weekly check-ins, maintenance schedules.
            </p>
            <Link href="/chat" className="inline-block mt-4 px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 transition-colors">
              Create an automation
            </Link>
          </div>
        </section>

        {/* Suggested Automations */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Suggested Automations</h2>
          <div className="space-y-2">
            {[
              { icon: '💳', name: 'Bill Reminders', desc: 'Get reminded 3 days before bills are due', schedule: 'Monthly' },
              { icon: '☀️', name: 'Morning Briefing', desc: 'Daily summary of schedule and priorities', schedule: 'Daily 8am' },
              { icon: '🌙', name: 'Evening Check-in', desc: 'Log habits and plan tomorrow', schedule: 'Daily 9pm' },
              { icon: '📊', name: 'Weekly Review', desc: 'Summarize accomplishments and plan next week', schedule: 'Sundays' },
              { icon: '💰', name: 'Spending Alert', desc: 'Alert when daily spending exceeds threshold', schedule: 'Real-time' },
              { icon: '🎂', name: 'Birthday Reminders', desc: 'Remind you about upcoming birthdays', schedule: '3 days before' },
              { icon: '🚗', name: 'Car Maintenance', desc: 'Oil change, tire rotation reminders', schedule: 'Every 3 months' },
              { icon: '💊', name: 'Medication Reminder', desc: 'Daily reminder to take meds', schedule: 'Daily' },
            ].map((auto) => (
              <Link
                key={auto.name}
                href="/chat"
                className="flex items-center gap-4 p-4 rounded-xl border border-[var(--border)] hover:border-violet-500/20 hover:bg-[var(--muted)]/20 transition-all"
              >
                <span className="text-2xl">{auto.icon}</span>
                <div className="flex-1">
                  <p className="text-sm font-medium">{auto.name}</p>
                  <p className="text-xs text-[var(--muted-foreground)]">{auto.desc}</p>
                </div>
                <span className="text-xs text-[var(--muted-foreground)] bg-[var(--muted)] px-2 py-0.5 rounded-full">{auto.schedule}</span>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
