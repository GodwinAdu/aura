'use client';

import Link from 'next/link';

export default function DocumentsPage() {
  return (
    <div className="h-full overflow-y-auto p-6 lg:p-8">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Documents 📄</h1>
            <p className="text-[var(--muted-foreground)] mt-1">Your personal filing system — receipts, contracts, notes, templates.</p>
          </div>
        </div>

        {/* Categories */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { icon: '📝', label: 'Notes', count: 0 },
            { icon: '🧾', label: 'Receipts', count: 0 },
            { icon: '📋', label: 'Contracts', count: 0 },
            { icon: '📊', label: 'Tax Docs', count: 0 },
            { icon: '🏥', label: 'Medical', count: 0 },
            { icon: '🛡️', label: 'Insurance', count: 0 },
            { icon: '📑', label: 'Templates', count: 0 },
            { icon: '📁', label: 'Other', count: 0 },
          ].map((cat) => (
            <div key={cat.label} className="border border-[var(--border)] rounded-xl p-4 text-center hover:border-violet-500/20 transition-colors cursor-pointer">
              <span className="text-2xl">{cat.icon}</span>
              <p className="text-xs font-medium mt-1.5">{cat.label}</p>
              <p className="text-[10px] text-[var(--muted-foreground)]">{cat.count} files</p>
            </div>
          ))}
        </div>

        {/* Recent Documents */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Recent Documents</h2>
          <div className="border border-dashed border-[var(--border)] rounded-xl p-8 text-center">
            <p className="text-3xl mb-3">📄</p>
            <p className="font-medium">No documents yet</p>
            <p className="text-sm text-[var(--muted-foreground)] mt-1 max-w-sm mx-auto">
              Tell Aura to save documents: &quot;Save this as a receipt&quot;, &quot;Draft a resignation letter template&quot;, &quot;Store my insurance policy details&quot;
            </p>
            <Link href="/chat" className="inline-block mt-4 px-4 py-2 rounded-lg bg-violet-600 text-white text-sm font-medium hover:bg-violet-500 transition-colors">
              Save a document with Aura
            </Link>
          </div>
        </section>

        {/* Templates */}
        <section>
          <h2 className="text-sm font-semibold text-[var(--muted-foreground)] uppercase tracking-wide mb-3">Quick Templates</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {['Meeting Notes', 'Todo List', 'Thank You Letter', 'Expense Report', 'Project Plan', 'Complaint Letter'].map((template) => (
              <Link
                key={template}
                href="/chat"
                className="px-3 py-2 rounded-lg border border-[var(--border)] text-sm text-center hover:bg-[var(--muted)]/30 transition-colors"
              >
                {template}
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
