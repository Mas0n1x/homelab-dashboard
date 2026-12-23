/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { cookies } from 'next/headers';
import { Providers } from './providers';
import '@/styles/globals.css';

// Schriften werden beim Build geladen und vom eigenen Server ausgeliefert — kein Aufruf an Google beim Seitenaufbau.
const inter = Inter({ subsets: ['latin'], weight: ['300', '400', '500', '600', '700'], variable: '--font-inter', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono', display: 'swap' });

// Jede Seite wird je Aufruf erzeugt, sonst trügen ihre Skripte kein CSP-Merkmal (proxy.ts).
export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#07070b',
};

export const metadata: Metadata = {
  title: 'Homelab Dashboard',
  description: 'Homelab Management Dashboard',
  icons: {
    icon: '/favicon.svg',
    apple: '/icons/icon-192.png',
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Homelab', statusBarStyle: 'black-translucent' },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Theme kommt aus einem Cookie, damit die Seite ohne Aufblitzen im richtigen Look erscheint.
  const theme = (await cookies()).get('theme')?.value === 'light' ? 'light' : 'dark';
  return (
    <html lang="de" data-theme={theme} suppressHydrationWarning className={`${inter.variable} ${mono.variable}`}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
