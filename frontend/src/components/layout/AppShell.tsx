/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { Dock } from './Dock';
import { Background } from './Background';
import { SnackHost } from '@/components/ui/SnackHost';

interface AppShellProps {
  children: React.ReactNode;
  connected: boolean;
}

export function AppShell({ children, connected }: AppShellProps) {
  return (
    <>
      <Background />
      <Sidebar />

      {/* Inhalt: Platz für die schwebende Icon-Leiste (60 px + Rand). Die Leiste klappt über den Inhalt auf,
          schiebt ihn also nie. overflow-x-hidden verhindert, dass ein zu breites Kind die Seite verschiebbar macht. */}
      <div className="overflow-x-hidden" style={{ marginLeft: 'var(--sidebar-width, 0px)' }}>
        <TopBar connected={connected} />
        <main className="px-4 lg:px-6 py-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-28 min-h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] overflow-x-hidden">
          {children}
        </main>
      </div>

      <Dock />
      <SnackHost />

      <style jsx global>{`
        @media (min-width: 768px) {
          :root { --sidebar-width: 84px; }
        }
        @media (max-width: 767px) {
          :root { --sidebar-width: 0px; }
        }
      `}</style>
    </>
  );
}
