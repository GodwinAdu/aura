'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const tabs = [
  { href: '/chat', label: 'Chat', icon: '💬' },
  { href: '/settings', label: 'Settings', icon: '⚙️' },
];

export function MobileNav() {
  const pathname = usePathname();

  // Don't render on desktop (sidebar handles it) or on root redirect
  if (pathname === '/') return null;

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[var(--background)]/95 backdrop-blur-xl border-t border-[var(--border)] pb-[env(safe-area-inset-bottom)]">
      <ul className="flex items-center justify-around h-14 px-4">
        {tabs.map((tab) => {
          const isActive = pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                className={`flex flex-col items-center justify-center w-16 h-12 rounded-xl transition-all ${
                  isActive
                    ? 'text-violet-400 bg-violet-500/10'
                    : 'text-[var(--muted-foreground)]'
                }`}
              >
                <span className="text-lg">{tab.icon}</span>
                <span className={`text-[10px] mt-0.5 font-medium ${isActive ? 'text-violet-400' : ''}`}>
                  {tab.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
