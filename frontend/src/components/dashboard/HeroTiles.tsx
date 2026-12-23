/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ArrowUpRight } from 'lucide-react';
import { useFleetStore } from '@/stores/fleetStore';
import { useServerStore } from '@/stores/serverStore';
import { useAttention } from '@/hooks/useAttention';
import { Zaehler } from '@/components/ui/Zaehler';
import { Sparkline } from '@/components/ui/Sparkline';
import { formatBytes, formatBytesPerSec, istErreichbar, zahl } from '@/lib/formatters';
import * as api from '@/lib/api';
import type { MetricRange, MetricRangePoint } from '@/lib/types';

const ZEITRAEUME: { id: MetricRange; label: string }[] = [
  { id: '1h', label: '1 Std.' },
  { id: '6h', label: '6 Std.' },
  { id: '24h', label: '24 Std.' },
  { id: '7d', label: '7 Tage' },
  { id: '30d', label: '30 Tage' },
];

/** Weiche Kurve durch die Punkte (Catmull-Rom → Bézier) — wie die Wellen im V45-Entwurf. */
function weichePfade(werte: number[], w: number, h: number, max: number) {
  const pts = werte.map((v, i) => [(i / Math.max(werte.length - 1, 1)) * w, h - (Math.min(Math.max(v, 0), max) / max) * h] as const);
  if (pts.length < 2) return { linie: '', flaeche: '' };
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return { linie: d, flaeche: `${d} L${w},${h} L0,${h} Z` };
}

function Verlauf({ cpu, ram }: { cpu: number[]; ram: number[] }) {
  const id = useId().replace(/:/g, '');
  const W = 600, H = 150;
  if (cpu.length < 2) {
    return <div className="h-[150px] flex items-center justify-center text-[12px] opacity-70">Sammle Daten …</div>;
  }
  const c = weichePfade(cpu, W, H, 100);
  const r = weichePfade(ram, W, H, 100);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-[150px]" role="img" aria-label="Verlauf von CPU und RAM">
      <defs>
        <linearGradient id={`c-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent-color)" stopOpacity="0.4" />
          <stop offset="100%" stopColor="var(--accent-color)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[25, 50, 75].map(p => (
        <line key={p} x1="0" x2={W} y1={H - (p / 100) * H} y2={H - (p / 100) * H} stroke="currentColor" strokeOpacity={p === 50 ? 0.16 : 0.07} strokeDasharray={p === 50 ? '4 5' : undefined} vectorEffect="non-scaling-stroke" />
      ))}
      <path d={c.flaeche} fill={`url(#c-${id})`} />
      <path d={c.linie} fill="none" stroke="var(--accent-light)" strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {ram.length > 1 && <path d={r.linie} fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.6" strokeDasharray="5 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

function Ring({ prozent, farbe, spur, children }: { prozent: number; farbe: string; spur: string; children?: React.ReactNode }) {
  const r = 42, u = 2 * Math.PI * r;
  const p = Math.min(Math.max(prozent, 0), 100);
  return (
    <div className="relative w-[112px] h-[112px] flex-shrink-0">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke={spur} strokeOpacity="0.1" strokeWidth="11" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={farbe} strokeWidth="11" strokeLinecap="round" strokeDasharray={`${(p / 100) * u} ${u}`} style={{ transition: 'stroke-dasharray 0.8s cubic-bezier(0.16,1,0.3,1)' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

function Kopf({ label, href }: { label: string; href?: string }) {
  return (
    <div className="flex items-center justify-between mb-2">
      <span className="tile-label">{label}</span>
      {href && (
        <Link href={href} aria-label={`${label} öffnen`} className="opacity-60 hover:opacity-100 transition-opacity">
          <ArrowUpRight className="w-4 h-4" />
        </Link>
      )}
    </div>
  );
}

/**
 * Startseiten-Bühne im V45-Look: farbige Kacheln mit den wichtigsten Flotten-Kennzahlen.
 * Live-Werte kommen aus dem Flotten-Store (WebSocket), der Verlauf aus der Metrik-Historie.
 */
export function HeroTiles() {
  const { servers } = useServerStore();
  const { serverData } = useFleetStore();
  const { data: attention } = useAttention();
  const [zeitraum, setZeitraum] = useState<MetricRange>('24h');
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);

  const verlaufId = gewaehlt && servers.some(s => s.id === gewaehlt) ? gewaehlt : servers[0]?.id;
  const { data: verlauf } = useQuery({
    queryKey: ['hero-verlauf', verlaufId, zeitraum],
    queryFn: () => api.getMetricsRange(verlaufId as string, zeitraum),
    enabled: !!verlaufId,
    refetchInterval: 60000,
    staleTime: 30000,
    retry: false,
  });
  const punkte: MetricRangePoint[] = verlauf?.points ?? [];
  const cpuReihe = useMemo(() => punkte.map(p => p.cpu ?? 0), [punkte]);
  const ramReihe = useMemo(() => punkte.map(p => p.mem ?? 0), [punkte]);
  const rxReihe = useMemo(() => punkte.map(p => p.rx ?? 0), [punkte]);

  // Flottenwerte aus dem Live-Store
  let cpuSumme = 0, cpuN = 0, memUsed = 0, memTotal = 0, diskUsed = 0, diskTotal = 0, rx = 0, tx = 0, laeuft = 0, gesamtCt = 0;
  const jeServer = servers.map(server => {
    const d = serverData[server.id];
    const ct = d?.containers ?? [];
    const run = ct.filter(c => c.state === 'running').length;
    laeuft += run; gesamtCt += ct.length;
    if (d?.system) {
      cpuSumme += d.system.cpu.total; cpuN++;
      memUsed += d.system.memory.used; memTotal += d.system.memory.total;
      for (const k of d.system.disk ?? []) { diskUsed += k.used || 0; diskTotal += k.total || 0; }
      for (const n of d.system.network ?? []) { rx += n.rxRate || 0; tx += n.txRate || 0; }
    }
    return { server, run, total: ct.length, cpu: d?.system?.cpu.total ?? null, online: istErreichbar(server.status) };
  });
  const cpuMittel = cpuN ? cpuSumme / cpuN : 0;
  const ramProzent = memTotal ? (memUsed / memTotal) * 100 : 0;
  const diskProzent = diskTotal ? (diskUsed / diskTotal) * 100 : 0;
  const online = jeServer.filter(s => s.online).length;
  const kritisch = attention?.counts.critical ?? 0;
  const warnung = attention?.counts.warning ?? 0;
  const info = attention?.counts.info ?? 0;
  const alarmMax = Math.max(kritisch, warnung, info, 1);

  const gewaehlterServer = servers.find(s => s.id === verlaufId);

  return (
    <div className="space-y-4">
      {/* Zeitraum-Pillen steuern den großen Verlauf */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {/* Verlauf — 2 Spalten */}
        <div className="tile col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="tile-label">Auslastung · {gewaehlterServer?.name ?? 'Flotte'}</span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3xl sm:text-4xl font-bold tabular-nums whitespace-nowrap"><Zaehler wert={cpuMittel} nachkomma={1} suffix=" %" /></span>
                <span className="tile-sub">Ø CPU jetzt · RAM {zahl(ramProzent, 0)} %</span>
              </div>
            </div>
            <div className="pill-tabs" role="group" aria-label="Zeitraum">
              {ZEITRAEUME.map(z => (
                <button key={z.id} className="pill-tab" aria-pressed={zeitraum === z.id} onClick={() => setZeitraum(z.id)}>{z.label}</button>
              ))}
            </div>
          </div>
          <div className="mt-3 -mx-1"><Verlauf cpu={cpuReihe} ram={ramReihe} /></div>
          <div className="flex items-center justify-between gap-2 mt-1">
            <span className="tile-sub flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5"><span className="w-4 h-[2px] bg-accent-light rounded" /> CPU</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-current opacity-50" /> RAM</span>
            </span>
            {servers.length > 1 && (
              <div className="flex gap-1 flex-wrap justify-end">
                {servers.map(s => (
                  <button
                    key={s.id}
                    onClick={() => setGewaehlt(s.id)}
                    className={clsx('px-2.5 py-0.5 rounded-full text-[11px] transition-colors', s.id === verlaufId ? 'bg-white/[0.14] font-semibold' : 'bg-white/[0.06] hover:bg-white/[0.1] text-white/70')}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Container */}
        <div className="tile flex flex-col">
          <Kopf label="Container" href="/status" />
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-3xl sm:text-4xl font-bold tabular-nums whitespace-nowrap"><Zaehler wert={laeuft} /></span>
            <span className="tile-sub">von {gesamtCt} laufen</span>
          </div>
          <div className="mt-4 h-2 rounded-full tile-track overflow-hidden sm:hidden">
            <div className="h-full rounded-full tile-fill transition-all duration-700" style={{ width: `${gesamtCt ? (laeuft / gesamtCt) * 100 : 0}%` }} />
          </div>
          <div className="mt-3 space-y-2.5 hidden sm:block">
            {jeServer.map(s => (
              <div key={s.server.id}>
                <div className="flex justify-between text-[11.5px] mb-1">
                  <span className="truncate pr-2">{s.server.name}</span>
                  <span className="tabular-nums font-semibold">{s.run}/{s.total}</span>
                </div>
                <div className="h-1.5 rounded-full tile-track overflow-hidden">
                  <div className="h-full rounded-full tile-fill transition-all duration-700" style={{ width: `${s.total ? (s.run / s.total) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Server */}
        <div className="tile flex flex-col">
          <Kopf label="Server" href="/" />
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-3xl sm:text-4xl font-bold tabular-nums whitespace-nowrap"><Zaehler wert={online} />/{servers.length}</span>
            <span className="tile-sub">online</span>
          </div>
          <div className="mt-3 flex items-end gap-2 flex-1 min-h-[64px] sm:min-h-[96px]">
            {jeServer.map(s => (
              <div key={s.server.id} className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1" title={`${s.server.name}: ${s.cpu != null ? zahl(s.cpu, 0) + ' % CPU' : 'keine Daten'}`}>
                <div className="w-full max-w-[34px] rounded-t-lg rounded-b-sm transition-all duration-700" style={{ height: `${Math.max(s.cpu ?? 0, 6)}%`, background: s.online ? 'linear-gradient(180deg, var(--accent-light), var(--accent-color))' : 'rgb(var(--fg-rgb) / 0.2)' }} />
                <span className="hidden sm:block text-[10px] opacity-70 truncate w-full text-center">{s.server.name}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Speicher */}
        <div className="tile">
          <Kopf label="Speicher" href="/status" />
          <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
            <Ring prozent={diskProzent} farbe="var(--accent-color)" spur="currentColor">
              <span className="text-xl font-bold tabular-nums leading-none">{zahl(diskProzent, 0)} %</span>
              <span className="text-[10px] opacity-70 mt-0.5">belegt</span>
            </Ring>
            <div className="min-w-0 text-[12px] space-y-1.5 text-center sm:text-left">
              <div><span className="block tile-sub">Genutzt</span><span className="font-semibold">{formatBytes(diskUsed)}</span></div>
              <div><span className="block tile-sub">Gesamt</span><span className="font-semibold">{formatBytes(diskTotal)}</span></div>
            </div>
          </div>
        </div>

        {/* RAM */}
        <div className="tile flex flex-col">
          <Kopf label="Arbeitsspeicher" />
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-3xl sm:text-4xl font-bold tabular-nums whitespace-nowrap"><Zaehler wert={ramProzent} nachkomma={0} suffix=" %" /></span>
            <span className="tile-sub">{memTotal ? `${formatBytes(memUsed)} / ${formatBytes(memTotal)}` : 'n. v.'}</span>
          </div>
          <div className="mt-auto pt-3"><Sparkline data={ramReihe} color="var(--accent-light)" height={72} min={0} max={100} strokeWidth={2} /></div>
        </div>

        {/* Netzwerk */}
        <div className="tile">
          <Kopf label="Netzwerk" href="/traffic" />
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between"><span className="tile-sub">↓ Empfang</span><span className="text-base sm:text-xl font-bold tabular-nums">{formatBytesPerSec(rx)}</span></div>
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between"><span className="tile-sub">↑ Senden</span><span className="text-base sm:text-xl font-bold tabular-nums">{formatBytesPerSec(tx)}</span></div>
          </div>
          <div className="mt-2"><Sparkline data={rxReihe} color="var(--accent-light)" height={40} strokeWidth={1.8} /></div>
        </div>

        {/* Alarme */}
        <div className="tile">
          <Kopf label="Alarme" href="/alerts" />
          <div className="flex flex-wrap items-baseline gap-x-1.5">
            <span className={clsx('text-4xl font-bold tabular-nums', kritisch ? 'text-red-400' : warnung ? 'text-amber-300' : 'text-emerald-400')}>
              <Zaehler wert={kritisch + warnung} />
            </span>
            <span className="tile-sub">{kritisch + warnung === 0 ? 'alles ruhig' : 'offen'}</span>
          </div>
          <div className="mt-3 flex items-end gap-3 h-[64px]">
            {[
              { l: 'Kritisch', v: kritisch, f: 'bg-red-400' },
              { l: 'Warnung', v: warnung, f: 'bg-amber-400' },
              { l: 'Info', v: info, f: 'bg-sky-400' },
            ].map(b => (
              <div key={b.l} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
                <span className="text-[11px] font-semibold tabular-nums">{b.v}</span>
                <div className={clsx('w-full rounded-t-lg transition-all duration-700', b.v ? b.f : 'bg-white/10')} style={{ height: `${b.v ? Math.max((b.v / alarmMax) * 70, 14) : 8}%` }} />
              </div>
            ))}
          </div>
          <div className="flex justify-between mt-1 text-[10px] opacity-60"><span>Kritisch</span><span>Warnung</span><span>Info</span></div>
        </div>
      </div>
    </div>
  );
}
