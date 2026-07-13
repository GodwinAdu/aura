import Link from 'next/link';

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
      {/* Hero */}
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
        <div className="h-20 w-20 rounded-2xl bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center mx-auto shadow-2xl shadow-violet-500/30">
          <svg width="36" height="36" viewBox="0 0 16 16" fill="none">
            <path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white" />
          </svg>
        </div>

        <h1 className="text-4xl md:text-5xl font-bold tracking-tight">
          Meet <span className="bg-gradient-to-r from-violet-400 to-purple-400 bg-clip-text text-transparent">Aura</span>
        </h1>

        <p className="text-lg text-[var(--muted-foreground)] max-w-lg mx-auto leading-relaxed">
          Your personal AI operating system. Remembers your life, manages your money, tracks your health, plans your days, and grows with you.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 justify-center pt-4">
          <Link href="/chat" className="px-6 py-3 rounded-xl bg-violet-600 text-white font-medium hover:bg-violet-500 transition-colors shadow-lg shadow-violet-500/20">
            Start Talking to Aura
          </Link>
          <Link href="/life" className="px-6 py-3 rounded-xl border border-[var(--border)] font-medium hover:bg-[var(--muted)]/50 transition-colors">
            View Dashboard
          </Link>
        </div>
      </div>

      {/* Features Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-16 max-w-3xl w-full">
        {[
          { icon: '🧠', title: 'Remembers Everything', desc: 'Your name, goals, preferences, history' },
          { icon: '📅', title: 'Manages Your Time', desc: 'Calendar, reminders, daily planning' },
          { icon: '💰', title: 'Tracks Your Money', desc: 'Budget, spending, subscriptions' },
          { icon: '💚', title: 'Monitors Health', desc: 'Sleep, exercise, habits, streaks' },
          { icon: '🎯', title: 'Achieves Your Goals', desc: 'Set, track, and celebrate progress' },
          { icon: '✉️', title: 'Handles Communication', desc: 'Draft emails, manage contacts' },
        ].map((feature) => (
          <div key={feature.title} className="p-4 rounded-xl border border-[var(--border)] text-left hover:border-violet-500/20 transition-colors">
            <span className="text-2xl">{feature.icon}</span>
            <p className="text-sm font-medium mt-2">{feature.title}</p>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">{feature.desc}</p>
          </div>
        ))}
      </div>

      {/* Footer */}
      <p className="text-xs text-[var(--muted-foreground)] mt-16">
        Built with Kernova Framework • Your data stays private
      </p>
    </div>
  );
}
