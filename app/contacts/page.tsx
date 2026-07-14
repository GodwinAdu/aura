'use client';

import Link from 'next/link';

export default function ContactsPage() {
  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold">People & Contacts 👤</h1>
          <p className="text-[var(--muted-foreground)] mt-1">Everyone you know — with context, history, and relationship details.</p>
        </div>

        {/* Relationship Groups */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {[
            { icon: '👨‍👩‍👧', label: 'Family', count: 0 },
            { icon: '👫', label: 'Friends', count: 0 },
            { icon: '💼', label: 'Work', count: 0 },
            { icon: '🤝', label: 'Clients', count: 0 },
            { icon: '🎓', label: 'Mentors', count: 0 },
            { icon: '👋', label: 'Others', count: 0 },
          ].map((group) => (
            <div key={group.label} className="border border-[var(--border)] rounded-xl p-4 text-center hover:border-violet-500/20 transition-colors cursor-pointer">
              <span className="text-2xl">{group.icon}</span>
              <p className="text-sm font-medium mt-1.5">{group.label}</p>
              <p className="text-xs text-[var(--muted-foreground)]">{group.count} people</p>
            </div>
          ))}
        </div>

        {/* Contact List */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">All Contacts</h2>
          <div className="border border-dashed border-[var(--border)] rounded-xl p-8 text-center">
            <p className="text-3xl mb-3">👤</p>
            <p className="font-medium">No contacts saved yet</p>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 max-w-sm mx-auto">
              Tell Aura about people: &quot;Remember John is my manager at Google&quot;, &quot;Sarah&apos;s birthday is March 15&quot;, &quot;I met David at the conference&quot;
            </p>
            <Link href="/chat" className="inline-block mt-4 px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 transition-colors">
              Add a contact with Aura
            </Link>
          </div>
        </section>

        {/* Upcoming */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Upcoming Birthdays & Events</h2>
          <div className="border border-[var(--border)] rounded-xl p-5">
            <p className="text-sm text-[var(--muted-foreground)]">
              Aura will remind you about birthdays, anniversaries, and when it&apos;s been a while since you reached out to someone.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
