/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';
import { LayoutDashboard, Bell, Mail, ListChecks, Activity, Server, Terminal, ShieldCheck } from 'lucide-react';
import { useAttention } from '@/hooks/useAttention';
import { useMailUnread } from '@/hooks/useMailUnread';
import { useServerStore } from '@/stores/serverStore';
import { istErreichbar } from '@/lib/formatters';

interface DockItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  /** Verlauf des runden Symbols */
  farbe: string;
  badge?: number;
}

/**
 * Schwebendes Dock am unteren Rand (nur Desktop): die täglichen Ziele als runde,
 * farbige Symbole plus eine Live-Pille, die sagt, was gerade Aufmerksamkeit braucht.
 */
export function Dock() {
  const pathname = usePathname();
  const { data } = useAttention();
  const { total: ungelesen } = useMailUnread();
  const { servers } = useServerStore();

  const kritisch = data?.counts.critical ?? 0;
  const warnung = data?.counts.warning ?? 0;
  const online = servers.filter(s => istErreichbar(s.status)).length;

  const items: DockItem[] = [
    { href: '/', label: 'Fleet', icon: <LayoutDashboard className="w-5 h-5" />, farbe: 'from-sky-400 to-blue-600' },
    { href: '/alerts', label: 'Alarme', icon: <Bell className="w-5 h-5" />, farbe: 'from-rose-400 to-red-600', badge: kritisch + warnung },
    { href: '/mail', label: 'Mail', icon: <Mail className="w-5 h-5" />, farbe: 'from-amber-300 to-orange-500', badge: ungelesen },
    { href: '/tasks', label: 'Aufgaben', icon: <ListChecks className="w-5 h-5" />, farbe: 'from-lime-300 to-emerald-500' },
    { href: '/status', label: 'Status', icon: <Activity className="w-5 h-5" />, farbe: 'from-fuchsia-400 to-pink-600' },
    { href: '/proxmox', label: 'Proxmox', icon: <Server className="w-5 h-5" />, farbe: 'from-teal-300 to-cyan-600' },
    { href: '/terminal', label: 'Terminal', icon: <Terminal className="w-5 h-5" />, farbe: 'from-violet-400 to-purple-700' },
  ];

  // Live-Pille: das Dringendste zuerst, sonst „alles ruhig".
  const top = data?.items.find(i => i.severity === 'critical') ?? data?.items.find(i => i.severity === 'warning');
  const pille = top
    ? { href: top.href, titel: top.title, detail: top.detail, ton: top.severity === 'critical' ? 'bg-red-500' : 'bg-amber-500' }
    : { href: '/status', titel: 'Alles ruhig', detail: servers.length ? `${online}/${servers.length} Server online` : 'Keine Alarme', ton: 'bg-emerald-500' };

  return (
    <div
      className="hidden md:flex fixed bottom-4 right-0 z-40 justify-center pointer-events-none"
      style={{ left: 'var(--sidebar-width, 0px)' }}
    >
      <nav aria-label="Schnellzugriff" className="dock pointer-events-auto flex items-center gap-2 rounded-full p-2 max-w-[calc(100vw-7rem)]">
        {items.map(item => {
          const aktiv = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link key={item.href} href={item.href} aria-label={item.label} className="group relative flex flex-col items-center">
              <motion.span
                whileHover={{ scale: 1.14, y: -3 }}
                whileTap={{ scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                className={clsx(
                  'relative w-11 h-11 rounded-full flex items-center justify-center text-white bg-gradient-to-br shadow-[0_6px_16px_-4px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.35)]',
                  item.farbe
                )}
              >
                {item.icon}
                {!!item.badge && item.badge > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-500 border-2 border-[#12121a] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </motion.span>
              {aktiv && <span className="absolute -bottom-1 w-1 h-1 rounded-full bg-white/90" />}
              <span className="pointer-events-none absolute -top-9 px-2 py-1 rounded-lg bg-black/80 border border-white/10 text-[11px] text-white whitespace-nowrap opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-150">
                {item.label}
              </span>
            </Link>
          );
        })}

        <span className="w-px h-7 bg-white/10 mx-1 hidden lg:block" />

        <Link
          href={pille.href}
          className="hidden lg:flex items-center gap-2.5 pl-1.5 pr-4 h-11 rounded-full bg-white/[0.06] border border-white/[0.07] hover:bg-white/[0.1] transition-colors min-w-0 max-w-[260px]"
        >
          <span className={clsx('w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0', pille.ton)}>
            <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block text-[12px] font-semibold truncate">{pille.titel}</span>
            <span className="block text-[10.5px] text-white/55 truncate">{pille.detail}</span>
          </span>
        </Link>

        <Link href="/zugaenge" aria-label="Zugänge" className="hidden lg:flex w-11 h-11 rounded-full items-center justify-center bg-white/[0.06] border border-white/[0.07] hover:bg-white/[0.12] text-white/80 transition-colors">
          <ShieldCheck className="w-5 h-5" />
        </Link>
      </nav>
    </div>
  );
}
