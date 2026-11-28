'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChatIcon, BrainIcon, ActivityIcon, SettingsIcon } from './components/icons';

const tabs = [
  { href: '/chat', label: 'Chat', Icon: ChatIcon },
  { href: '/memory', label: 'Memory', Icon: BrainIcon },
  { href: '/activity', label: 'Activity', Icon: ActivityIcon },
  { href: '/settings', label: 'Settings', Icon: SettingsIcon },
];

export function MobileNav() {
  const pathname = usePathname();
  if (pathname === '/' || pathname.startsWith('/login')) return null;

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 safe-bottom">
      {/* Glassmorphic background */}
      <div className="absolute inset-0 glass border-t border-white/10 dark:border-white/5" />
      
      {/* Gradient accent line */}
      <div 
        className="absolute top-0 left-0 right-0 h-[1px] opacity-50"
        style={{ background: 'linear-gradient(90deg, transparent, rgba(139, 92, 246, 0.5), rgba(236, 72, 153, 0.5), transparent)' }}
      />
      
      <ul className="relative flex items-center justify-around h-16 px-2">
        {tabs.map((tab) => {
          const isActive = pathname.startsWith(tab.href);
          
          return (
            <li key={tab.href}>
              <Link 
                href={tab.href} 
                className={`
                  relative flex flex-col items-center justify-center 
                  w-16 h-14 rounded-2xl
                  transition-all duration-300 ease-out
                  ${isActive 
                    ? 'text-white' 
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] active:scale-95'
                  }
                `}
              >
                {/* Active background with gradient */}
                {isActive && (
                  <div className="absolute inset-1 rounded-xl bg-gradient-to-br from-violet-600 to-purple-600 shadow-lg shadow-violet-500/25 animate-scale-in" />
                )}
                
                {/* Icon */}
                <span className={`relative z-10 nav-icon ${isActive ? 'active' : ''}`}>
                  <tab.Icon size={22} />
                </span>
                
                {/* Label */}
                <span className={`
                  relative z-10 text-[10px] font-medium mt-0.5
                  transition-all duration-300
                  ${isActive ? 'opacity-100' : 'opacity-70'}
                `}>
                  {tab.label}
                </span>
                
                {/* Active indicator dot */}
                {isActive && (
                  <span className="absolute -bottom-0.5 w-1 h-1 rounded-full bg-white/80 animate-scale-in" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
