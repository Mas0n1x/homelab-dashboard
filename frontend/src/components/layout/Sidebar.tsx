/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useRef } from 'react';
import {
  Activity, Box, Mail, Settings,
  Server, Terminal, FileText, Wrench, LayoutDashboard, ChevronDown, FolderOpen,
  Cpu,
  ListChecks,
  Gamepad2,
  Globe,
  Bot,
  KeyRound,
  Bell,
  Menu, X, FolderKanban, Euro,
} from 'lucide-react';
import { clsx } from 'clsx';
import { motion, AnimatePresence } from 'framer-motion';
import { useServerStore } from '@/stores/serverStore';
import { useMailUnread } from '@/hooks/useMailUnread';
import { useAttention } from '@/hooks/useAttention';

import { istErreichbar } from '@/lib/formatters';
interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

interface ServerSubNav {
  href: (id: string) => string;
  label: string;
  icon: React.ReactNode;
}

const SERVER_SUB_NAV: ServerSubNav[] = [
  { href: (id) => `/server/${id}`, label: 'Übersicht', icon: <Cpu className="w-4 h-4" /> },
  { href: (id) => `/server/${id}/docker`, label: 'Docker', icon: <Box className="w-4 h-4" /> },
  { href: (id) => `/server/${id}/logs`, label: 'Logs', icon: <FileText className="w-4 h-4" /> },
  { href: (id) => `/server/${id}/maintenance`, label: 'Wartung', icon: <Wrench className="w-4 h-4" /> },
];

// Werkzeuge nach Aufgabe gruppiert statt als flache Liste von zehn Punkten.
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Zentrale',
    items: [
      { href: '/projekte', label: 'Projekte', icon: <FolderKanban className="w-4 h-4" /> },
      { href: '/geld', label: 'Geld', icon: <Euro className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Betrieb',
    items: [
      { href: '/alerts', label: 'Alarme', icon: <Bell className="w-4 h-4" /> },
      { href: '/status', label: 'Status', icon: <Activity className="w-4 h-4" /> },
      { href: '/proxmox', label: 'Proxmox', icon: <Server className="w-4 h-4" /> },
      { href: '/traffic', label: 'Traffic', icon: <Globe className="w-4 h-4" /> },
      { href: '/terminal', label: 'Terminal', icon: <Terminal className="w-4 h-4" /> },
      { href: '/files', label: 'Dateien', icon: <FolderOpen className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Arbeit',
    items: [
      { href: '/tasks', label: 'Aufgaben', icon: <ListChecks className="w-4 h-4" /> },
      { href: '/mail', label: 'Mail', icon: <Mail className="w-4 h-4" /> },
      { href: '/zugaenge', label: 'Zugänge', icon: <KeyRound className="w-4 h-4" /> },
    ],
  },
  {
    label: 'Spiele & Bots',
    items: [
      { href: '/minecraft', label: 'Minecraft', icon: <Gamepad2 className="w-4 h-4" /> },
      { href: '/bots', label: 'Discord-Bots', icon: <Bot className="w-4 h-4" /> },
    ],
  },
];

const SYSTEM_NAV: NavItem[] = [
  { href: '/settings', label: 'Einstellungen', icon: <Settings className="w-4 h-4" /> },
];

/** Zähler an den Navigationspunkten: ungelesene Mails, offene Alarme. */
function useNavBadges() {
  const { total: unreadMail } = useMailUnread();
  const { data } = useAttention();
  const alarme = data ? data.counts.critical + data.counts.warning : 0;
  return (href: string): number | undefined =>
    href === '/mail' ? unreadMail : href === '/alerts' ? alarme : undefined;
}

export function Sidebar() {
  const pathname = usePathname();
  const { servers } = useServerStore();
  const badgeFor = useNavBadges();
  const [open, setOpen] = useState(false);
  const [expandedServers, setExpandedServers] = useState<Record<string, boolean>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Beim Überfahren kurz warten (kein Aufflackern beim Vorbeiwischen), beim Verlassen etwas später schließen.
  const planen = (ziel: boolean, ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(ziel), ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // Nach einem Seitenwechsel schließt das Panel — die Leiste soll nicht über dem Inhalt kleben.
  useEffect(() => { clearTimeout(timer.current); setOpen(false); }, [pathname]);

  const toggleServer = (id: string) => setExpandedServers(prev => ({ ...prev, [id]: !prev[id] }));
  const isActive = (href: string) => pathname === href;
  const isServerActive = (serverId: string) => pathname.startsWith(`/server/${serverId}`);

  return (
    <>
      {/* Desktop: schwebende Icon-Leiste, die beim Überfahren zum Panel aufklappt (überlagert den Inhalt, schiebt ihn nicht) */}
      <aside
        className="hidden md:block fixed left-3 top-3 bottom-3 z-50 w-[60px]"
        onMouseEnter={() => planen(true, 90)}
        onMouseLeave={() => planen(false, 160)}
        onFocus={() => planen(true, 0)}
        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) planen(false, 80); }}
      >
        <div
          className={clsx(
            'rail-panel absolute left-0 top-0 bottom-0 rounded-[28px] overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
            open ? 'w-[248px]' : 'w-[60px]'
          )}
        >
          <div className="flex flex-col h-full">
            {/* Logo — Klick klappt auf (für Touch-Geräte ohne Hover) */}
            <button
              onClick={() => { clearTimeout(timer.current); setOpen(o => !o); }}
              aria-label={open ? 'Navigation einklappen' : 'Navigation ausklappen'}
              className="flex items-center h-16 px-2 flex-shrink-0 text-left"
            >
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-accent-light to-accent flex items-center justify-center flex-shrink-0 shadow-[0_6px_20px_-4px_rgba(var(--accent-rgb),0.65)]">
                <Activity className="w-5 h-5 text-white" />
              </span>
              <span className={clsx('ml-3 text-[15px] font-semibold whitespace-nowrap transition-opacity duration-200', open ? 'opacity-100' : 'opacity-0')}>
                Control Center
              </span>
            </button>

            <nav className="flex-1 overflow-y-auto overflow-x-hidden pb-2 px-2 scrollbar-hide">
              <RailLink href="/" icon={<LayoutDashboard className="w-[18px] h-[18px]" />} label="Fleet" active={pathname === '/'} open={open} />

              <RailHeading label="Server" open={open} />
              {servers.map(server => (
                <div key={server.id}>
                  <RailItem
                    open={open}
                    label={server.name}
                    active={isServerActive(server.id)}
                    title={server.name}
                    onClick={open ? () => toggleServer(server.id) : undefined}
                    href={open ? undefined : `/server/${server.id}`}
                    icon={
                      <span className="relative">
                        <Server className="w-[18px] h-[18px]" />
                        <span
                          className={clsx(
                            'absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#0e0e14]',
                            istErreichbar(server.status)
                              ? 'bg-emerald-400 shadow-[0_0_6px_rgba(16,185,129,0.6)]'
                              : 'bg-red-400 shadow-[0_0_6px_rgba(239,68,68,0.6)]'
                          )}
                        />
                      </span>
                    }
                    trailing={<ChevronDown className={clsx('w-3.5 h-3.5 text-white/50 transition-transform duration-200', expandedServers[server.id] && 'rotate-180')} />}
                    ariaExpanded={open ? !!expandedServers[server.id] : undefined}
                  />
                  <AnimatePresence>
                    {open && expandedServers[server.id] && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="ml-6 pl-3 border-l border-white/[0.08] my-1 space-y-0.5">
                          {SERVER_SUB_NAV.map(sub => {
                            const href = sub.href(server.id);
                            return (
                              <Link
                                key={href}
                                href={href}
                                className={clsx(
                                  'flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12px] transition-colors',
                                  isActive(href) ? 'bg-white/[0.1] text-white' : 'text-white/60 hover:text-white hover:bg-white/[0.05]'
                                )}
                              >
                                {sub.icon}
                                <span>{sub.label}</span>
                              </Link>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ))}

              {NAV_GROUPS.map(group => (
                <div key={group.label}>
                  <RailHeading label={group.label} open={open} />
                  {group.items.map(item => (
                    <RailLink
                      key={item.href}
                      href={item.href}
                      icon={item.icon}
                      label={item.label}
                      active={pathname === item.href || pathname.startsWith(item.href + '/')}
                      open={open}
                      badge={badgeFor(item.href)}
                    />
                  ))}
                </div>
              ))}

              <RailHeading label="System" open={open} />
              {SYSTEM_NAV.map(item => (
                <RailLink key={item.href} href={item.href} icon={item.icon} label={item.label} active={pathname === item.href} open={open} />
              ))}
            </nav>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Nav */}
      <MobileBottomNav pathname={pathname} />
    </>
  );
}

/** Gruppenüberschrift: eingeklappt ein feiner Strich, aufgeklappt der Name — gleiche Höhe, damit nichts springt. */
function RailHeading({ label, open }: { label: string; open: boolean }) {
  return (
    <div className="relative h-7 mt-1 flex items-end px-3 pb-1">
      <span className={clsx('absolute left-3 right-3 top-1/2 h-px bg-white/[0.09] transition-opacity duration-200', open ? 'opacity-0' : 'opacity-100')} />
      <span className={clsx('text-[10.5px] uppercase tracking-[0.14em] text-white/45 font-medium whitespace-nowrap transition-opacity duration-200', open ? 'opacity-100' : 'opacity-0')}>
        {label}
      </span>
    </div>
  );
}

const RAIL_ITEM = 'relative flex items-center w-full h-11 rounded-2xl text-[13px] transition-colors duration-150';
const railTon = (active: boolean) => active
  ? 'bg-accent/[0.18] text-accent-light'
  : 'text-white/65 hover:text-white hover:bg-white/[0.07]';

/** Eintrag der Leiste: Symbol in fester 44-px-Zelle (bleibt beim Aufklappen an Ort und Stelle), Beschriftung blendet ein. */
function RailItem({ icon, label, open, active, badge, trailing, href, onClick, title, ariaExpanded }: {
  icon: React.ReactNode; label: string; open: boolean; active: boolean; badge?: number;
  trailing?: React.ReactNode; href?: string; onClick?: () => void; title?: string; ariaExpanded?: boolean;
}) {
  const inhalt = (
    <>
      <span className="w-11 h-11 flex items-center justify-center flex-shrink-0 relative">
        {icon}
        {!open && !!badge && badge > 0 && (
          <span className="absolute top-1 right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-accent text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </span>
      <span className={clsx('flex-1 min-w-0 text-left truncate whitespace-nowrap transition-opacity duration-200', open ? 'opacity-100' : 'opacity-0')}>{label}</span>
      {open && !!badge && badge > 0 && (
        <span className="mr-3 flex-shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-accent/25 text-[11px] font-semibold text-accent-light flex items-center justify-center tabular-nums">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
      {open && trailing && <span className="mr-3 flex-shrink-0">{trailing}</span>}
    </>
  );
  const klasse = clsx(RAIL_ITEM, railTon(active));
  if (href) return <Link href={href} className={klasse} title={title ?? (open ? undefined : label)}>{inhalt}</Link>;
  return <button onClick={onClick} className={klasse} title={title} aria-expanded={ariaExpanded} aria-label={label}>{inhalt}</button>;
}

function RailLink({ href, icon, label, active, open, badge }: {
  href: string; icon: React.ReactNode; label: string; active: boolean; open: boolean; badge?: number;
}) {
  return <RailItem href={href} icon={icon} label={label} open={open} active={active} badge={badge} />;
}

function MobileBottomNav({ pathname }: { pathname: string }) {
  const { servers } = useServerStore();
  const { total: unread } = useMailUnread();
  const badgeFor = useNavBadges();
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedServers, setExpandedServers] = useState<Record<string, boolean>>({});
  const toggleServer = (id: string) => setExpandedServers(prev => ({ ...prev, [id]: !prev[id] }));

  // Menü-Overlay bei Navigationswechsel schließen
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  // Body-Scroll sperren solange das Overlay offen ist
  useEffect(() => {
    if (menuOpen) {
      document.body.style.overflow = 'hidden';
      return () => { document.body.style.overflow = ''; };
    }
  }, [menuOpen]);

  // Die vier Ziele, die im Alltag am häufigsten gebraucht werden (plus Menü = fünf
  // gleich breite Spalten). Status und Terminal sind über das Menü einen Tipp entfernt.
  const MOBILE_NAV: { href: string; label: string; icon: React.ReactNode; badge?: number }[] = [
    { href: '/', label: 'Fleet', icon: <LayoutDashboard className="w-5 h-5" /> },
    { href: '/tasks', label: 'Aufgaben', icon: <ListChecks className="w-5 h-5" /> },
    { href: '/mail', label: 'Mail', icon: <Mail className="w-5 h-5" />, badge: unread },
    { href: '/alerts', label: 'Alarme', icon: <Bell className="w-5 h-5" />, badge: badgeFor('/alerts') },
  ];

  const linkCls = (active: boolean) => clsx(
    'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors',
    active ? 'bg-white/[0.08] text-white' : 'text-white/70 active:bg-white/[0.04]'
  );

  return (
    <>
      <nav className="md:hidden fixed left-3 right-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 rounded-[28px] overflow-hidden dock">
        <div className="relative z-10 grid grid-cols-5 items-center h-16">
          {MOBILE_NAV.map(item => {
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={clsx(
                  'relative flex flex-col items-center justify-center gap-0.5 py-1.5 transition-colors duration-200',
                  active ? 'text-accent-light' : 'text-white/50 active:text-white/70'
                )}
              >
                <span className="relative">
                  {item.icon}
                  {!!item.badge && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-accent text-[10px] font-bold text-white flex items-center justify-center tabular-nums shadow-[0_0_8px_rgba(var(--accent-rgb),0.5)]">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className="text-[11px] font-medium">{item.label}</span>
                {active && (
                  <motion.div
                    layoutId="mobile-nav-active"
                    className="absolute bottom-0 w-8 h-0.5 rounded-full bg-accent-light"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
              </Link>
            );
          })}
          <button
            onClick={() => setMenuOpen(true)}
            className={clsx(
              'flex flex-col items-center justify-center gap-0.5 py-1.5 transition-colors duration-200',
              menuOpen ? 'text-accent-light' : 'text-white/50 active:text-white/70'
            )}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[11px] font-medium">Menü</span>
          </button>
        </div>
      </nav>

      {/* Vollständiges Navigations-Overlay (alle Tools + Server-Details) */}
      <AnimatePresence>
        {menuOpen && (
          <div className="md:hidden fixed inset-0 z-[60]">
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMenuOpen(false)}
            />
            <motion.div
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 38 }}
              className="absolute bottom-0 left-0 right-0 max-h-[85vh] rounded-t-3xl border-t border-white/[0.08] overflow-hidden"
            >
              <div className="absolute inset-0 sidebar-glass" />
              <div className="relative z-10 flex flex-col max-h-[85vh]">
                <div className="flex items-center justify-between px-5 pt-4 pb-3 flex-shrink-0">
                  <span className="text-base font-semibold">Navigation</span>
                  <button onClick={() => setMenuOpen(false)} aria-label="Menü schließen" className="w-9 h-9 rounded-xl flex items-center justify-center text-white/65 active:bg-white/[0.06]">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="mx-4 h-px bg-white/[0.06] flex-shrink-0" />

                <div className="flex-1 overflow-y-auto px-3 py-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-4">
                  {/* Tools zuerst — die werden am häufigsten angetippt und lagen
                      vorher unterhalb der drei Server-Blöcke außerhalb des Bildes. */}
                  {NAV_GROUPS.map(group => (
                    <div key={group.label}>
                      <p className="px-2 mb-1.5 text-[11px] uppercase tracking-widest text-white/50 font-medium">{group.label}</p>
                      <div className="grid grid-cols-2 gap-1">
                        {group.items.map(item => {
                          const badge = badgeFor(item.href);
                          return (
                            <Link key={item.href} href={item.href} className={linkCls(pathname === item.href || pathname.startsWith(item.href + '/'))}>
                              {item.icon}
                              <span>{item.label}</span>
                              {!!badge && badge > 0 && (
                                <span className="ml-auto min-w-[18px] h-[18px] px-1.5 rounded-full bg-accent/20 border border-accent/30 text-[11px] font-semibold text-accent-light flex items-center justify-center tabular-nums">
                                  {badge > 99 ? '99+' : badge}
                                </span>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <div>
                    <p className="px-2 mb-1.5 text-[11px] uppercase tracking-widest text-white/50 font-medium">System</p>
                    <div className="grid grid-cols-2 gap-1">
                      {SYSTEM_NAV.map(item => (
                        <Link key={item.href} href={item.href} className={linkCls(pathname === item.href)}>
                          {item.icon}<span>{item.label}</span>
                        </Link>
                      ))}
                    </div>
                  </div>

                  {/* Server: Kopfzeile führt direkt zur Übersicht, Unterpunkte
                      klappen erst auf Wunsch aus — spart drei Viertel der Höhe. */}
                  <div>
                    <p className="px-2 mb-1.5 text-[11px] uppercase tracking-widest text-white/50 font-medium">Server</p>
                    <div className="space-y-1.5">
                      {servers.map(server => {
                        const open = !!expandedServers[server.id];
                        return (
                          <div key={server.id} className="rounded-2xl bg-white/[0.02] border border-white/[0.05] overflow-hidden">
                            <div className="flex items-center">
                              <Link
                                href={`/server/${server.id}`}
                                className="flex items-center gap-2.5 px-3 py-2.5 flex-1 min-w-0 active:bg-white/[0.04]"
                              >
                                <div className="relative flex-shrink-0">
                                  <Server className="w-4 h-4 text-white/70" />
                                  <span className={clsx('absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#0a0a1a]',
                                    istErreichbar(server.status) ? 'bg-emerald-400' : 'bg-red-400')} />
                                </div>
                                <span className="text-[13px] font-medium truncate">{server.name}</span>
                              </Link>
                              <button
                                onClick={() => toggleServer(server.id)}
                                className="px-3 py-3 text-white/50 active:text-white/70"
                                aria-label={open ? 'Unterpunkte einklappen' : 'Unterpunkte anzeigen'}
                              >
                                <ChevronDown className={clsx('w-4 h-4 transition-transform', open && 'rotate-180')} />
                              </button>
                            </div>
                            {open && (
                              <div className="grid grid-cols-2 gap-1 px-2 pb-2">
                                {SERVER_SUB_NAV.map(sub => {
                                  const href = sub.href(server.id);
                                  return (
                                    <Link key={href} href={href} className={linkCls(pathname === href)}>
                                      {sub.icon}
                                      <span className="text-[13px]">{sub.label}</span>
                                    </Link>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
