/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState, useEffect } from 'react';
import { WifiOff, Search, LogOut, Sun, Moon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/authStore';
import { beendeSitzung } from '@/lib/session';
import { getStoredTheme, toggleThemeMode } from '@/lib/theme';
import { NotificationDropdown } from './NotificationDropdown';
import { WeatherChip, WEATHER_LOCATIONS } from '@/components/dashboard/WeatherWidget';

interface TopBarProps {
  connected: boolean;
}

export function TopBar({ connected }: TopBarProps) {
  const router = useRouter();
  const { logout } = useAuthStore();
  const [time, setTime] = useState('');
  const [hell, setHell] = useState(false);
  useEffect(() => {
    const lesen = () => setHell(getStoredTheme().mode === 'light');
    lesen();
    window.addEventListener('theme-changed', lesen);
    return () => window.removeEventListener('theme-changed', lesen);
  }, []);

  // Die Uhr tickt nur, solange die Seite im Vordergrund ist UND sie überhaupt
  // sichtbar ist (ab lg). Vorher lief sie sekündlich auch auf dem Handy weiter,
  // wo sie gar nicht angezeigt wird.
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;

    const update = () => {
      setTime(new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    };

    const mq = window.matchMedia('(min-width: 1024px)');

    const steuern = () => {
      const laufen = mq.matches && document.visibilityState === 'visible';
      if (laufen && !interval) {
        update();
        interval = setInterval(update, 1000);
      } else if (!laufen && interval) {
        clearInterval(interval);
        interval = undefined;
      }
    };

    steuern();
    mq.addEventListener('change', steuern);
    document.addEventListener('visibilitychange', steuern);
    return () => {
      if (interval) clearInterval(interval);
      mq.removeEventListener('change', steuern);
      document.removeEventListener('visibilitychange', steuern);
    };
  }, []);

  const handleLogout = async () => {
    await beendeSitzung();
    logout();
    router.replace('/login');
  };

  const openCommandPalette = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
  };

  return (
    <header className="h-[calc(4rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] flex items-center justify-between px-4 lg:px-6 flex-shrink-0">
      {/* Left: Command Bar Trigger + Wetter */}
      <div className="flex items-center gap-2 min-w-0">
      <button
        onClick={openCommandPalette}
        aria-label="Suche und Befehle öffnen (Strg+K)"
        className="flex items-center gap-2 pl-3.5 pr-2.5 h-9 rounded-full bg-white/[0.05] border border-white/[0.07] hover:bg-white/[0.1] transition-all text-sm text-white/55 hover:text-white/80 max-w-xs"
      >
        <Search className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Suchen...</span>
        <kbd className="hidden sm:inline ml-auto text-[11px] px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.08] text-white/50 font-mono">
          {'\u2318'}K
        </kbd>
      </button>
      <div className="hidden xl:flex items-center gap-1.5">
        {WEATHER_LOCATIONS.map(l => <WeatherChip key={l.city} location={l} />)}
      </div>
      </div>

      {/* Right: Status + Notifications + Clock + Logout */}
      <div className="flex items-center gap-2">
        {/* Connection Status */}
        <div className="flex items-center gap-1.5 px-3 h-9 rounded-full bg-white/[0.05] border border-white/[0.07]">
          {connected ? (
            <>
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span className="text-[12px] text-emerald-400/80 font-medium">Live</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3 h-3 text-red-400/60" />
              <span className="text-[12px] text-red-400/60 font-medium">Offline</span>
            </>
          )}
        </div>

        <button onClick={toggleThemeMode} className="icon-btn" aria-label={hell ? 'Dunkles Theme' : 'Helles Theme'} title={hell ? 'Dunkles Theme' : 'Helles Theme'}>
          {hell ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
        </button>

        {/* Notifications */}
        <NotificationDropdown />

        {/* Clock */}
        <span className="text-[12px] font-mono text-white/55 hidden lg:flex items-center px-3 h-9 rounded-full bg-white/[0.05] border border-white/[0.07]">
          {time}
        </span>

        {/* Konto: Avatar führt zu den Einstellungen, daneben Abmelden */}
        <Link
          href="/settings"
          aria-label="Einstellungen"
          title="Einstellungen"
          className="w-9 h-9 rounded-full bg-gradient-to-br from-accent-light to-accent flex items-center justify-center text-[12px] font-bold text-white shadow-[0_4px_14px_-3px_rgba(var(--accent-rgb),0.6)] hover:brightness-110 transition"
        >
          MB
        </Link>
        <button onClick={handleLogout} className="icon-btn max-md:!hidden" title="Abmelden" aria-label="Abmelden">
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
