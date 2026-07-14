import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';
import { MobileNav } from './mobile-nav';

export const metadata: Metadata = {
  title: 'Aura — Your Personal AI',
  description: 'Autonomous AI agent that manages your life.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased bg-[var(--background)] text-[var(--foreground)]">
        <Providers>
          {children}
          <MobileNav />
        </Providers>
      </body>
    </html>
  );
}
