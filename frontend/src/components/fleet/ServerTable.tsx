/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ArrowUpRight, CalendarClock, Loader2, Play, Power, RotateCw } from 'lucide-react';
import * as api from '@/lib/api';
import type { ProxmoxGast, ProxmoxStatus } from '@/lib/api';
import { zahl } from '@/lib/formatters';
import { LEVEL_HEX, LEVEL_TEXT, level, type Level } from '@/lib/health';
import { useServerStore } from '@/stores/serverStore';
import { useFleetStore, type ServerData } from '@/stores/fleetStore';
import type { Server as ServerType } from '@/lib/types';
import { Skeleton } from '@/components/ui/Skeleton';
import { useServerMetrics } from './useServerMetrics';
import { StatusBadges, daysUntil, formatBytes, formatRate, kurzeLaufzeit, relativeTime, useCardNav, useTunnel } from './serverCardShared';

const EMPTY: ServerData = { system: null, containers: [], docker: null, lastUpdated: 0 };

/** Gemeinsames Spaltenraster für Kopf-, Gruppen- und Datenzeilen — nur so bleiben sie bündig. */
const GRID = 'grid items-center gap-x-3 md:gap-x-5 px-4 grid-cols-[minmax(0,1fr)_3.25rem_3.25rem_3.25rem] md:grid-cols-[minmax(0,1fr)_5.5rem_5.5rem_5.5rem_4rem_5rem_5.5rem_3.5rem]';
const NUR_BREIT = 'hidden md:block';

/** „Mason (VM)" → „Mason": die Art steckt in Gruppe und Einrückung, nicht im Namen. */
const kurzName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, '');
const schluessel = (name: string) => kurzName(name).toLowerCase();

function istHomelab(s: ServerType) {
  return !!s.is_local || /homelab|\(vm\)/i.test(`${s.provider ?? ''} ${s.name}`);
}

/** Laufzeit aus Proxmox-Sekunden, im selben Format wie bei den Glances-Servern. */
function sekundenLaufzeit(s: number): string {
  if (!s) return '–';
  const t = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  if (t > 0) return `${t} T ${h} Std`;
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h} Std ${m} Min` : `${m} Min`;
}

function Wert({ percent, stufe = 'ok', title, leer = '–' }: { percent: number | null; stufe?: Level; title?: string; leer?: string }) {
  return (
    <div className="space-y-1.5" title={title}>
      <div className={clsx('text-[12px] tabular-nums text-right md:text-left', percent == null ? 'text-white/35' : stufe === 'ok' ? 'text-white/80' : LEVEL_TEXT[stufe])}>
        {percent == null ? leer : `${zahl(percent, 0)} %`}
      </div>
      <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden">
        {percent != null && (
          <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.min(percent, 100)}%`, background: stufe === 'ok' ? 'rgba(var(--accent-rgb),0.8)' : LEVEL_HEX[stufe] }} />
        )}
      </div>
    </div>
  );
}

function Name({ an, name, zusatz, kind, children }: { an: boolean; name: string; zusatz?: string; kind?: 'mitte' | 'ende'; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0 self-stretch">
      {kind && (
        // Baumlinie: zeigt, dass der Gast auf dem Host darüber läuft
        <span aria-hidden className="relative w-5 self-stretch flex-shrink-0">
          <span className={clsx('absolute left-1 -top-2.5 w-px bg-white/15', kind === 'ende' ? 'h-[calc(50%+0.625rem)]' : '-bottom-2.5')} />
          <span className="absolute left-1 top-1/2 w-3 h-px bg-white/15" />
        </span>
      )}
      <span className={clsx('w-2 h-2 rounded-full flex-shrink-0', an ? 'bg-emerald-400' : 'bg-red-400')} />
      <span className="text-sm font-medium truncate">{name}</span>
      {zusatz && <span className="hidden lg:inline text-[11px] text-white/40 font-mono truncate">{zusatz}</span>}
      {children && <span className="hidden sm:flex items-center gap-1 flex-shrink-0">{children}</span>}
    </div>
  );
}

type Aktion = (g: ProxmoxGast, aktion: string, text: string, frage?: string) => void;

function GastAktionen({ gast: g, beschaeftigt, onAktion }: { gast?: ProxmoxGast; beschaeftigt: boolean; onAktion: Aktion }) {
  if (!g) return <span className={NUR_BREIT} />;
  const knopf = 'p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-accent/60 transition-colors';
  const klick = (...args: Parameters<Aktion>) => (e: React.MouseEvent) => { e.stopPropagation(); onAktion(...args); };
  return (
    <div className="hidden md:flex items-center justify-end gap-0.5">
      {beschaeftigt ? <Loader2 className="w-4 h-4 m-1.5 animate-spin text-white/55" /> : g.status === 'running' ? (
        <>
          <button className={knopf} aria-label={`${g.name} neu starten`} title="Neu starten"
            onClick={klick(g, 'reboot', 'wird neu gestartet', `${g.name} neu starten?`)}><RotateCw className="w-3.5 h-3.5" /></button>
          <button className={clsx(knopf, 'hover:!text-red-300')} aria-label={`${g.name} herunterfahren`} title="Herunterfahren"
            onClick={klick(g, 'shutdown', 'fährt herunter', `${g.name} herunterfahren?`)}><Power className="w-3.5 h-3.5" /></button>
        </>
      ) : (
        <button className={knopf} aria-label={`${g.name} starten`} title="Starten"
          onClick={klick(g, 'start', 'startet')}><Play className="w-3.5 h-3.5" /></button>
      )}
    </div>
  );
}

const ZEILE = 'py-2.5 border-t border-white/[0.04]';

interface ZeilenProps { kind?: 'mitte' | 'ende'; gast?: ProxmoxGast; beschaeftigt: boolean; onAktion: Aktion }

function ServerZeile({ server, data, kind, ...aktionen }: ZeilenProps & { server: ServerType; data: ServerData }) {
  const m = useServerMetrics(server, data);
  const tunnel = useTunnel(server);
  const nav = useCardNav(server);
  const alarm = m.alerts.length > 0 && !m.maintenance;
  const ablauf = daysUntil(server.expires_at);
  const kontakt = relativeTime(server.lastSeen);
  const mem = data.system?.memory;

  return (
    <div
      {...nav}
      title={m.hasData ? `${server.host} · ↓ ${formatRate(m.rx)} ↑ ${formatRate(m.tx)}` : server.host}
      className={clsx(GRID, ZEILE, 'cursor-pointer transition-colors hover:bg-white/[0.04] focus-visible:bg-white/[0.06] focus-visible:outline-none', alarm && 'bg-red-500/[0.07]', !m.isOnline && 'bg-red-500/[0.05]')}
    >
      <Name an={m.isOnline} name={kurzName(server.name)} zusatz={server.host} kind={kind}>
        <StatusBadges alerts={m.alerts} maintenance={m.maintenance} tunnel={tunnel && tunnel.status !== 'healthy' ? tunnel : undefined} />
        {ablauf != null && ablauf <= 14 && (
          <span className="flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md border bg-amber-500/10 border-amber-500/25 text-amber-400">
            <CalendarClock className="w-2.5 h-2.5" />{ablauf <= 0 ? 'abgelaufen' : `${ablauf} T`}
          </span>
        )}
      </Name>
      {m.hasData && m.isOnline ? (
        <>
          <Wert percent={m.cpu} stufe={m.levels.cpu} />
          <Wert percent={m.memFehlt ? null : m.mem} stufe={m.levels.ram} leer="n. v."
            title={m.memFehlt || !mem ? 'Gast-Agent nicht erreichbar' : `${formatBytes(mem.used)} / ${formatBytes(mem.total)}`} />
          <Wert percent={m.diskFehlt ? null : m.disk} stufe={m.levels.disk} leer="n. v."
            title={m.disks.map(d => `${d.mountPoint}: ${formatBytes(d.used)} / ${formatBytes(d.total)}`).join('\n')} />
          <span className={clsx(NUR_BREIT, 'text-[12px] tabular-nums', m.temp == null ? 'text-white/35' : m.levels.temp === 'ok' ? 'text-white/70' : LEVEL_TEXT[m.levels.temp])}>
            {m.temp != null ? `${zahl(m.temp, 0)} °C` : '–'}
          </span>
          <span className={clsx(NUR_BREIT, 'text-[12px] tabular-nums', !m.hasDocker ? 'text-white/35' : m.running < m.totalCt ? 'text-amber-400' : 'text-white/70')}>
            {m.hasDocker ? `${m.running}/${m.totalCt}` : '–'}
          </span>
          <span className={clsx(NUR_BREIT, 'text-[12px] tabular-nums text-white/55 whitespace-nowrap')}>{kurzeLaufzeit(data.system?.uptime)}</span>
        </>
      ) : (
        <span className="col-span-3 md:col-span-6 text-[12px] text-white/50">
          {m.isOnline ? 'Verbinde…' : `Offline${kontakt ? ` · letzter Kontakt ${kontakt}` : ''}`}
        </span>
      )}
      <GastAktionen {...aktionen} />
    </div>
  );
}

/** Gast oder Host, den das Dashboard nur über Proxmox kennt (kein eigener Server-Eintrag). */
function ProxmoxZeile({ name, zusatz, an, cpu, mem, maxmem, disk, maxdisk, uptime, kind, ...aktionen }: ZeilenProps & {
  name: string; zusatz: string; an: boolean; cpu: number; mem: number; maxmem: number; disk?: number; maxdisk?: number; uptime: number;
}) {
  const memPct = maxmem ? (mem / maxmem) * 100 : null;
  const diskPct = disk && maxdisk ? (disk / maxdisk) * 100 : null;
  return (
    <div className={clsx(GRID, ZEILE)}>
      <Name an={an} name={name} zusatz={zusatz} kind={kind} />
      {an ? (
        <>
          <Wert percent={cpu * 100} stufe={level(cpu * 100, 90)} />
          <Wert percent={memPct} stufe={level(memPct ?? 0, 90)} title={`${formatBytes(mem)} / ${formatBytes(maxmem)}`} />
          <Wert percent={diskPct} stufe={level(diskPct ?? 0, 90)} />
          <span className={clsx(NUR_BREIT, 'text-[12px] text-white/35')}>–</span>
          <span className={clsx(NUR_BREIT, 'text-[12px] text-white/35')}>–</span>
          <span className={clsx(NUR_BREIT, 'text-[12px] tabular-nums text-white/55 whitespace-nowrap')}>{sekundenLaufzeit(uptime)}</span>
        </>
      ) : (
        <span className="col-span-3 md:col-span-6 text-[12px] text-white/50">Gestoppt</span>
      )}
      <GastAktionen {...aktionen} />
    </div>
  );
}

function Gruppe({ titel, rechts }: { titel: string; rechts?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-1.5 border-t border-white/[0.06] bg-white/[0.025]">
      <h3 className="text-[11px] uppercase tracking-widest text-white/50 font-medium">{titel}</h3>
      {rechts}
    </div>
  );
}

/**
 * Alle Server in einer Tabelle, nach Standort gruppiert. Der Proxmox-Host trägt
 * seine Gäste eingerückt darunter — jede Maschine steht damit genau einmal da.
 */
export function ServerTable() {
  const { servers } = useServerStore();
  const { serverData } = useFleetStore();
  const qc = useQueryClient();
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [aktiv, setAktiv] = useState<number | null>(null);

  const { data: pve } = useQuery<ProxmoxStatus>({
    queryKey: ['proxmox-status'],
    queryFn: api.getProxmoxStatus,
    refetchInterval: 10000,
    staleTime: 5000,
    retry: false,
  });

  const mut = useMutation({
    mutationFn: ({ g, aktion }: { g: ProxmoxGast; aktion: string; text: string }) => api.proxmoxGastAktion(g.typ, g.vmid, aktion),
    onSuccess: (_r, v) => {
      setMeldung({ ok: true, text: `${v.g.name} ${v.text}` });
      setTimeout(() => qc.invalidateQueries({ queryKey: ['proxmox-status'] }), 1500);
    },
    onError: (e: Error) => setMeldung({ ok: false, text: e.message }),
    onSettled: () => { setAktiv(null); setTimeout(() => setMeldung(null), 6000); },
  });

  const onAktion: Aktion = (g, aktion, text, frage) => {
    if (frage && !window.confirm(frage)) return;
    setAktiv(g.vmid);
    setMeldung(null);
    mut.mutate({ g, aktion, text });
  };

  const node = pve?.konfiguriert ? pve.node : undefined;
  const gaeste = node ? (pve?.gaeste ?? []).filter(g => !g.vorlage) : [];
  const nachName = new Map(servers.map(s => [schluessel(s.name), s]));
  const host = node ? nachName.get(node.name.toLowerCase()) : undefined;
  const gastServer = new Set(gaeste.map(g => nachName.get(g.name.toLowerCase())?.id).filter(Boolean));
  const uebrige = servers.filter(s => s.id !== host?.id && !gastServer.has(s.id));
  const vps = uebrige.filter(s => !istHomelab(s));
  const lokal = uebrige.filter(istHomelab);

  const daten = (s: ServerType) => serverData[s.id] || EMPTY;
  const zeile = (s: ServerType) => <ServerZeile key={s.id} server={s} data={daten(s)} beschaeftigt={false} onAktion={onAktion} />;
  const kopf = 'text-[11px] uppercase tracking-wider text-white/40';

  if (servers.length === 0) {
    return (
      <div className="glass-card p-4 space-y-3" aria-hidden="true">
        {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-6 w-full" />)}
      </div>
    );
  }

  return (
    <div className="glass-card overflow-hidden">
      <div className="relative z-10">
        <div className={clsx(GRID, 'py-2.5')} aria-hidden="true">
          <span className={kopf}>Server</span>
          <span className={clsx(kopf, 'text-right md:text-left')}>CPU</span>
          <span className={clsx(kopf, 'text-right md:text-left')}>RAM</span>
          <span className={clsx(kopf, 'text-right md:text-left')}>Platte</span>
          <span className={clsx(kopf, NUR_BREIT)}>Temp</span>
          <span className={clsx(kopf, NUR_BREIT)}>Container</span>
          <span className={clsx(kopf, NUR_BREIT)}>Uptime</span>
          <span className={NUR_BREIT} />
        </div>

        {vps.length > 0 && <><Gruppe titel="VPS" />{vps.map(zeile)}</>}

        {(node || lokal.length > 0) && (
          <Gruppe
            titel="Homelab"
            rechts={node && (
              <Link href="/proxmox" className="flex items-center gap-1 text-[11px] text-white/50 hover:text-white/85 transition-colors">
                Proxmox: Snapshots &amp; Aufgaben <ArrowUpRight className="w-3 h-3" />
              </Link>
            )}
          />
        )}

        {node && (host ? zeile(host) : (
          <ProxmoxZeile name={node.name} zusatz={`Proxmox ${pve?.version ?? ''}`} an cpu={node.cpu} mem={node.mem} maxmem={node.maxmem}
            disk={node.disk} maxdisk={node.maxdisk} uptime={node.uptime} beschaeftigt={false} onAktion={onAktion} />
        ))}
        {gaeste.map((g, i) => {
          const s = nachName.get(g.name.toLowerCase());
          const gemeinsam = { kind: i === gaeste.length - 1 ? 'ende' as const : 'mitte' as const, gast: g, beschaeftigt: aktiv === g.vmid, onAktion };
          // Läuft der Gast nicht, ist Proxmox die verlässlichere Quelle als die letzten Messwerte
          return s && g.status === 'running'
            ? <ServerZeile key={g.vmid} server={s} data={daten(s)} {...gemeinsam} />
            : <ProxmoxZeile key={g.vmid} name={g.name} zusatz={`${g.typ === 'qemu' ? 'VM' : 'CT'} ${g.vmid}`} an={g.status === 'running'}
                cpu={g.cpu} mem={g.mem} maxmem={g.maxmem} uptime={g.uptime} {...gemeinsam} />;
        })}

        {lokal.map(zeile)}

        {meldung && (
          <div role="status" className={clsx('px-4 py-2 text-[12px] border-t border-white/[0.06]', meldung.ok ? 'text-emerald-300' : 'text-red-300')}>
            {meldung.ok ? '✓ ' : '⚠ '}{meldung.text}
          </div>
        )}
      </div>
    </div>
  );
}
