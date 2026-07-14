'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const navItems = [
  { href: '/chat', label: 'Chat', icon: '💬', description: 'Talk to Aura' },
  { href: '/life', label: 'Life', icon: '🏠', description: 'Daily overview' },
  { href: '/goals', label: 'Goals', icon: '🎯', description: 'Track progress' },
  { href: '/finance', label: 'Finance', icon: '💰', description: 'Money & budget' },
  { href: '/health', label: 'Health', icon: '💚', description: 'Wellness tracker' },
  { href: '/documents', label: 'Docs', icon: '📄', description: 'Files & notes' },
  { href: '/contacts', label: 'People', icon: '👤', description: 'Relationships' },
  { href: '/automations', label: 'Auto', icon: '⚙️', description: 'Automations' },
];

export function Navigation() {
  const pathname = usePathname();

  // Don't show nav on landing page
  if (pathname === '/') return null;

  return (
    <aside className="hidden md:flex w-16 lg:w-56 flex-col border-r border-[var(--border)] bg-[var(--background)]">
      {/* Logo */}
      <div className="p-3 lg:p-4 border-b border-[var(--border)]">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-violet-600 to-purple-600 flex items-center justify-center shrink-0">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M8 1L14.9282 5V11L8 15L1.07179 11V5L8 1Z" fill="white" />
            </svg>
          </div>
          <span className="text-sm font-bold hidden lg:block">Aura</span>
        </Link>
      </div>

      {/* Nav Items */}
      <nav className="flex-1 p-2 lg:p-3 space-y-1">
        {navItems.map((item) => {
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-violet-500/10 text-violet-400'
                  : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50'
              }`}
            >
              <span className="text-base">{item.icon}</span>
              <span className="hidden lg:block font-medium">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Bottom */}
      <div className="p-3 lg:p-4 border-t border-[var(--border)]">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-full bg-gradient-to-br from-orange-400 to-pink-500 flex items-center justify-center text-white text-xs font-bold shrink-0">
            U
          </div>
          <div className="hidden lg:block min-w-0">
            <p className="text-xs font-medium truncate">User</p>
            <p className="text-[10px] text-[var(--muted-foreground)]">Personal Plan</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
