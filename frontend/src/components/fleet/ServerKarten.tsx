/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ArrowUpRight, Box, FileText, FolderOpen, Loader2, Play, Power, RotateCw, SlidersHorizontal, SquareTerminal } from 'lucide-react';
import * as api from '@/lib/api';
import type { ProxmoxGast, ProxmoxStatus } from '@/lib/api';
import { zahl } from '@/lib/formatters';
import { LEVEL_HEX, LEVEL_TEXT, level, type Level } from '@/lib/health';
import { useAlertOverview } from '@/hooks/useAttention';
import { useServerStore } from '@/stores/serverStore';
import { useFleetStore, type ServerData } from '@/stores/fleetStore';
import type { Server as ServerType } from '@/lib/types';
import { Skeleton } from '@/components/ui/Skeleton';
import { Modal } from '@/components/ui/Modal';
import { SteuerungPanel } from '@/components/server/SteuerungPanel';
import { berechneMetriken } from './useServerMetrics';
import { StatusBadges, daysUntil, formatBytes, kurzeLaufzeit, relativeTime, useCardNav, useTunnel } from './serverCardShared';

const EMPTY: ServerData = { system: null, containers: [], docker: null, lastUpdated: 0 };
const RASTER = 'grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3';
const KARTE = 'glass-card h-full p-4 flex flex-col gap-3';

/** „Mason (VM)" → „Mason": die Art steht in der Unterzeile. */
const kurzName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, '');
const schluessel = (name: string) => kurzName(name).toLowerCase();
const istHomelab = (s: ServerType) => !!s.is_local || /homelab|\(vm\)/i.test(`${s.provider ?? ''} ${s.name}`);

function sekundenLaufzeit(s: number): string {
  if (!s) return '–';
  const t = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  return t > 0 ? `${t} T ${h} Std` : `${h} Std ${Math.floor((s % 3600) / 60)} Min`;
}

interface Problem { text: string; stufe: Exclude<Level, 'ok'> }

function Wert({ label, percent, stufe = 'ok', title }: { label: string; percent: number | null; stufe?: Level; title?: string }) {
  return (
    <div className="space-y-1.5 min-w-0" title={title}>
      <div className="text-[11px] uppercase tracking-wider text-white/40">{label}</div>
      <div className={clsx('text-lg font-semibold tabular-nums leading-none', percent == null ? 'text-white/35' : stufe === 'ok' ? 'text-white/85' : LEVEL_TEXT[stufe])}>
        {percent == null ? 'n. v.' : `${zahl(percent, 0)} %`}
      </div>
      <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
        {percent != null && (
          <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.min(percent, 100)}%`, background: stufe === 'ok' ? 'rgba(var(--accent-rgb),0.8)' : LEVEL_HEX[stufe] }} />
        )}
      </div>
    </div>
  );
}

function Kopf({ an, name, unterzeile, children }: { an: boolean; name: string; unterzeile: string; children?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2 min-w-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className={clsx('w-2 h-2 rounded-full flex-shrink-0', an ? 'bg-emerald-400' : 'bg-red-400')} />
          <span className="text-[15px] font-semibold truncate">{name}</span>
        </div>
        <div className="text-[11px] text-white/45 truncate mt-0.5 pl-4">{unterzeile}</div>
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">{children}</div>
    </div>
  );
}

const KNOPF = 'flex flex-col items-center justify-center gap-0.5 min-h-[44px] min-w-0 px-1 rounded-lg border border-white/[0.06] bg-white/[0.02] text-[12px] text-white/65 hover:text-white hover:bg-white/[0.07] focus-visible:ring-2 focus-visible:ring-accent/60 transition-colors disabled:opacity-25 disabled:pointer-events-none';

type Aktion = (g: ProxmoxGast, aktion: string, text: string, frage?: string) => void;

/** Ein/Aus für Proxmox-Gäste — nur diese lassen sich von hier schalten. */
function Energie({ gast: g, beschaeftigt, onAktion }: { gast?: ProxmoxGast; beschaeftigt: boolean; onAktion: Aktion }) {
  if (!g) return null;
  const knopf = 'p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/[0.08] transition-colors';
  const klick = (...args: Parameters<Aktion>) => (e: React.MouseEvent) => { e.stopPropagation(); onAktion(...args); };
  if (beschaeftigt) return <Loader2 className="w-4 h-4 m-1.5 animate-spin text-white/55" />;
  if (g.status !== 'running') {
    return <button className={knopf} aria-label={`${g.name} starten`} title="Starten" onClick={klick(g, 'start', 'startet')}><Play className="w-4 h-4" /></button>;
  }
  return (
    <>
      <button className={knopf} aria-label={`${g.name} neu starten`} title="Neu starten"
        onClick={klick(g, 'reboot', 'wird neu gestartet', `${g.name} neu starten?`)}><RotateCw className="w-4 h-4" /></button>
      <button className={clsx(knopf, 'hover:!text-red-300')} aria-label={`${g.name} herunterfahren`} title="Herunterfahren"
        onClick={klick(g, 'shutdown', 'fährt herunter', `${g.name} herunterfahren?`)}><Power className="w-4 h-4" /></button>
    </>
  );
}

interface KartenProps { gast?: ProxmoxGast; beschaeftigt: boolean; onAktion: Aktion }

function ServerKarte({ server, data, probleme, m, wartung, onSteuern, ...aktionen }: KartenProps & {
  server: ServerType; data: ServerData; probleme: Problem[]; m: ReturnType<typeof berechneMetriken>;
  wartung?: { updates: number; neustartNoetig: boolean }; onSteuern: () => void;
}) {
  const router = useRouter();
  const nav = useCardNav(server);
  const tunnel = useTunnel(server);
  const setActiveServer = useServerStore(s => s.setActiveServer);
  const mem = data.system?.memory;
  const art = istHomelab(server) ? 'Homelab' : 'VPS';
  const unterzeile = [aktionen.gast ? `${aktionen.gast.typ === 'qemu' ? 'VM' : 'CT'} ${aktionen.gast.vmid}` : art, server.location, server.host].filter(Boolean).join(' · ');
  const schlimm = probleme.some(p => p.stufe === 'crit');

  // Die Knöpfe liegen auf der klickbaren Karte und dürfen den Klick nicht weitergeben.
  const oeffne = (ziel: string) => (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveServer(server.id);
    router.push(ziel);
  };
  const id = encodeURIComponent(server.id);
  const knoepfe = [
    { label: 'Terminal', icon: SquareTerminal, ziel: `/terminal?server=${id}`, an: !!server.ssh_host },
    { label: 'Docker', icon: Box, ziel: '/docker', an: m.hasDocker },
    { label: 'Logs', icon: FileText, ziel: '/logs', an: m.hasDocker },
    { label: 'Dateien', icon: FolderOpen, ziel: `/files?server=${id}`, an: !!server.ssh_host || server.id === 'local' },
  ];

  return (
    <div {...nav} className={clsx(KARTE, 'cursor-pointer transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-accent/60', schlimm && '!border-red-500/40')}>
      <Kopf an={m.isOnline} name={kurzName(server.name)} unterzeile={unterzeile}>
        <StatusBadges alerts={[]} maintenance={m.maintenance} tunnel={tunnel && tunnel.status !== 'healthy' ? tunnel : undefined} />
        <Energie {...aktionen} />
      </Kopf>

      {m.hasData && m.isOnline ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Wert label="CPU" percent={m.cpu} stufe={m.levels.cpu} />
            <Wert label="RAM" percent={m.memFehlt ? null : m.mem} stufe={m.levels.ram}
              title={m.memFehlt || !mem ? 'Gast-Agent nicht erreichbar' : `${formatBytes(mem.used)} / ${formatBytes(mem.total)}`} />
            <Wert label="Platte" percent={m.diskFehlt ? null : m.disk} stufe={m.levels.disk}
              title={m.disks.map(d => `${d.mountPoint}: ${formatBytes(d.used)} / ${formatBytes(d.total)}`).join('\n')} />
          </div>
          <div className="flex items-center justify-between gap-2 text-[12px] text-white/50 tabular-nums">
            <span>{m.hasDocker ? `${m.running}/${m.totalCt} Container` : 'Nur Monitoring'}</span>
            {m.temp != null && <span className={m.levels.temp === 'ok' ? undefined : LEVEL_TEXT[m.levels.temp]}>{zahl(m.temp, 0)} °C</span>}
            <span>läuft {kurzeLaufzeit(data.system?.uptime)}</span>
          </div>
        </>
      ) : (
        <p className="text-[12px] text-white/50 py-4">
          {m.isOnline ? 'Verbinde…' : `Keine Messwerte${relativeTime(server.lastSeen) ? ` · letzter Kontakt ${relativeTime(server.lastSeen)}` : ''}`}
        </p>
      )}

      {probleme.length > 0 && (
        <ul className="space-y-1">
          {probleme.map(p => <li key={p.text} className={clsx('text-[12px]', LEVEL_TEXT[p.stufe])}>⚠ {p.text}</li>)}
        </ul>
      )}

      {wartung && (wartung.updates > 0 || wartung.neustartNoetig) && (
        <button className="self-start text-[12px] text-sky-300/80 hover:text-sky-200 underline-offset-2 hover:underline"
          onClick={e => { e.stopPropagation(); onSteuern(); }} onKeyDown={e => e.stopPropagation()}>
          {[wartung.updates > 0 && `${wartung.updates} ${wartung.updates === 1 ? 'Update' : 'Updates'}`, wartung.neustartNoetig && 'Neustart nötig'].filter(Boolean).join(' · ')}
        </button>
      )}

      <div className="grid grid-cols-5 gap-1.5 mt-auto">
        {knoepfe.map(k => (
          <button key={k.label} className={KNOPF} disabled={!k.an} onClick={oeffne(k.ziel)} onKeyDown={e => e.stopPropagation()}>
            <k.icon className="w-3.5 h-3.5 flex-shrink-0" /><span className="max-w-full truncate text-[10px] sm:text-[11px]">{k.label}</span>
          </button>
        ))}
        <button className={KNOPF} disabled={!server.ssh_host} onClick={e => { e.stopPropagation(); onSteuern(); }} onKeyDown={e => e.stopPropagation()}>
          <SlidersHorizontal className="w-3.5 h-3.5 flex-shrink-0" /><span className="max-w-full truncate text-[10px] sm:text-[11px]">Steuern</span>
        </button>
      </div>
    </div>
  );
}

/** Gast oder Host, den das Dashboard nur über Proxmox kennt (kein eigener Server-Eintrag). */
function ProxmoxKarte({ name, unterzeile, an, cpu, mem, maxmem, disk, maxdisk, uptime, ...aktionen }: KartenProps & {
  name: string; unterzeile: string; an: boolean; cpu: number; mem: number; maxmem: number; disk?: number; maxdisk?: number; uptime: number;
}) {
  const memPct = maxmem ? (mem / maxmem) * 100 : null;
  const diskPct = disk && maxdisk ? (disk / maxdisk) * 100 : null;
  return (
    <div className={KARTE}>
      <Kopf an={an} name={name} unterzeile={unterzeile}><Energie {...aktionen} /></Kopf>
      {an ? (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Wert label="CPU" percent={cpu * 100} stufe={level(cpu * 100, 90)} />
            <Wert label="RAM" percent={memPct} stufe={level(memPct ?? 0, 90)} title={`${formatBytes(mem)} / ${formatBytes(maxmem)}`} />
            <Wert label="Platte" percent={diskPct} stufe={level(diskPct ?? 0, 90)} />
          </div>
          <div className="text-[12px] text-white/50 tabular-nums text-right mt-auto">läuft {sekundenLaufzeit(uptime)}</div>
        </>
      ) : (
        <p className="text-[12px] text-white/50 py-4">Gestoppt</p>
      )}
    </div>
  );
}

/** Eine Karte je Maschine; was Aufmerksamkeit braucht, steht oben. */
export function ServerKarten() {
  const { servers } = useServerStore();
  const { serverData } = useFleetStore();
  const { data: overview } = useAlertOverview();
  const qc = useQueryClient();
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [aktiv, setAktiv] = useState<number | null>(null);

  const [gesteuert, setGesteuert] = useState<ServerType | null>(null);
  const { data: wartung } = useQuery({ queryKey: ['steuerung-uebersicht'], queryFn: api.getSteuerungUebersicht, staleTime: 5 * 60 * 1000, retry: false });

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

  if (servers.length === 0) {
    return (
      <div className={RASTER} aria-hidden="true">
        {[0, 1, 2, 3].map(i => <div key={i} className="glass-card p-4"><Skeleton className="h-28 w-full" /></div>)}
      </div>
    );
  }

  const node = pve?.konfiguriert ? pve.node : undefined;
  const gaeste = node ? (pve?.gaeste ?? []).filter(g => !g.vorlage) : [];
  const nachName = new Map(servers.map(s => [schluessel(s.name), s]));
  const gastVon = new Map(gaeste.map(g => [nachName.get(g.name.toLowerCase())?.id, g]));

  const karten: { key: string; rang: number; knoten: ReactNode }[] = servers
    // Gestoppte Gäste zeigt die Proxmox-Karte: die letzten Messwerte wären veraltet.
    .filter(s => { const g = gastVon.get(s.id); return !g || g.status === 'running'; })
    .map(s => {
      const data = serverData[s.id] || EMPTY;
      const m = berechneMetriken(s, data, overview?.servers?.[s.id]);
      const probleme: Problem[] = [];
      if (!m.isOnline) probleme.push({ text: 'Server ist offline', stufe: 'crit' });
      if (!m.maintenance) m.alerts.forEach(a => probleme.push({ text: `${a.label}: ${zahl(a.value, 0)} (Schwelle ${a.limit})`, stufe: 'crit' }));
      const gestoppt = m.totalCt - m.running;
      if (m.isOnline && m.hasDocker && gestoppt > 0) probleme.push({ text: `${gestoppt} Container ${gestoppt === 1 ? 'läuft' : 'laufen'} nicht`, stufe: 'warn' });
      const ablauf = daysUntil(s.expires_at);
      if (ablauf != null && ablauf <= 14) probleme.push({ text: ablauf <= 0 ? 'Vertrag abgelaufen' : `Vertrag läuft in ${ablauf} Tagen ab`, stufe: 'warn' });
      return {
        key: s.id,
        rang: probleme.some(p => p.stufe === 'crit') ? 2 : probleme.length ? 1 : 0,
        knoten: <ServerKarte wartung={wartung?.[s.id]} onSteuern={() => setGesteuert(s)} server={s} data={data} m={m} probleme={probleme} gast={gastVon.get(s.id)} beschaeftigt={aktiv != null && gastVon.get(s.id)?.vmid === aktiv} onAktion={onAktion} />,
      };
    });

  if (node && !nachName.has(node.name.toLowerCase())) {
    karten.push({
      key: 'pve-host', rang: 0,
      knoten: <ProxmoxKarte name={node.name} unterzeile={`Proxmox ${pve?.version ?? ''}`} an cpu={node.cpu} mem={node.mem} maxmem={node.maxmem}
        disk={node.disk} maxdisk={node.maxdisk} uptime={node.uptime} beschaeftigt={false} onAktion={onAktion} />,
    });
  }
  gaeste.forEach(g => {
    if (nachName.has(g.name.toLowerCase()) && g.status === 'running') return;
    karten.push({
      key: `gast-${g.vmid}`, rang: 0,
      knoten: <ProxmoxKarte name={g.name} unterzeile={`${g.typ === 'qemu' ? 'VM' : 'CT'} ${g.vmid}`} an={g.status === 'running'}
        cpu={g.cpu} mem={g.mem} maxmem={g.maxmem} uptime={g.uptime} gast={g} beschaeftigt={aktiv === g.vmid} onAktion={onAktion} />,
    });
  });

  return (
    <div className="space-y-3">
      <div className={RASTER}>
        {karten.sort((a, b) => b.rang - a.rang).map(k => <div key={k.key} className="min-w-0">{k.knoten}</div>)}
      </div>
      {node && (
        <Link href="/proxmox" className="flex items-center justify-end gap-1 text-[12px] text-white/50 hover:text-white/85 transition-colors">
          Proxmox: Snapshots &amp; Aufgaben <ArrowUpRight className="w-3 h-3" />
        </Link>
      )}
      <Modal isOpen={!!gesteuert} onClose={() => setGesteuert(null)} title={gesteuert ? `${kurzName(gesteuert.name)} steuern` : ''} size="lg">
        {gesteuert && <SteuerungPanel serverId={gesteuert.id} />}
      </Modal>
      {meldung && (
        <div role="status" className={clsx('glass-card px-4 py-2 text-[12px]', meldung.ok ? 'text-emerald-300' : 'text-red-300')}>
          {meldung.ok ? '✓ ' : '⚠ '}{meldung.text}
        </div>
      )}
    </div>
  );
}
