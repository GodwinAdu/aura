import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';
import { Navigation } from './navigation';

export const metadata: Metadata = {
  title: 'Aura — Your Personal AI',
  description: 'Your personal AI operating system. Manages your life, remembers everything, connects with the world.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased bg-[var(--background)] text-[var(--foreground)]">
        <Providers>
          <div className="flex h-screen">
            <Navigation />
            <main className="flex-1 overflow-hidden">
              {children}
            </main>
          </div>
        </Providers>
      </body>
    </html>
  );
}
