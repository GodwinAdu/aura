'use client';

import Link from 'next/link';

export default function FinancePage() {
  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold">Finance 💰</h1>
          <p className="text-[var(--muted-foreground)] mt-1">Your money at a glance.</p>
        </div>

        {/* Budget Overview */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-[var(--border)] rounded-xl p-5">
            <p className="text-xs text-[var(--muted-foreground)] uppercase tracking-wide">Monthly Budget</p>
            <p className="text-2xl font-bold mt-1">—</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">Not set yet</p>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-5">
            <p className="text-xs text-[var(--muted-foreground)] uppercase tracking-wide">Spent This Month</p>
            <p className="text-2xl font-bold mt-1">$0</p>
            <p className="text-xs text-emerald-400 mt-1">On track</p>
          </div>
          <div className="border border-[var(--border)] rounded-xl p-5">
            <p className="text-xs text-[var(--muted-foreground)] uppercase tracking-wide">Savings Goal</p>
            <p className="text-2xl font-bold mt-1">—</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-1">Set with Aura</p>
          </div>
        </div>

        {/* Subscriptions */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Subscriptions</h2>
          <div className="border border-dashed border-[var(--border)] rounded-xl p-6 text-center">
            <p className="text-sm text-[var(--muted-foreground)]">
              Tell Aura about your subscriptions and she&apos;ll track them, alert you about renewals, and suggest what you might cancel.
            </p>
            <Link href="/chat" className="text-xs text-violet-400 hover:underline mt-3 inline-block">
              Log subscriptions with Aura →
            </Link>
          </div>
        </section>

        {/* Recent Spending */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Recent Spending</h2>
          <div className="border border-dashed border-[var(--border)] rounded-xl p-6 text-center">
            <p className="text-sm text-[var(--muted-foreground)]">
              Log expenses by chatting with Aura: &quot;I spent $45 on groceries&quot; or &quot;Paid $120 for electricity bill&quot;
            </p>
            <Link href="/chat" className="text-xs text-violet-400 hover:underline mt-3 inline-block">
              Log an expense →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
