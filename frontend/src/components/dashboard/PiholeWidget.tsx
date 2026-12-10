/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ShieldCheck, ShieldOff, Pause, Play } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { zahl } from '@/lib/formatters';
import * as api from '@/lib/api';

const ganz = (n: number) => n.toLocaleString('de-DE');

/** Blockrate, meistgeblockte Domains und Clients aus Pi-hole — Pausieren inklusive. */
export function PiholeWidget() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery({
    queryKey: ['pihole'],
    queryFn: () => api.getPihole(),
    refetchInterval: 60000,
    staleTime: 30000,
    retry: false,
  });
  const umschalten = useMutation({
    mutationFn: ({ an, minuten }: { an: boolean; minuten?: number }) => api.setPiholeBlocking(an, minuten),
    onSuccess: (neu) => queryClient.setQueryData(['pihole'], neu),
  });

  // Nicht eingerichtet: keine leere Kachel zeigen.
  if (data && !data.enabled) return null;

  const an = data?.blocking !== false;
  const bis = data?.pausedUntil ? new Date(data.pausedUntil).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : null;
  const max = Math.max(1, ...(data?.topBlocked ?? []).map(d => d.count));

  return (
    <GlassCard>
      <div className="flex items-center gap-2 mb-3">
        <div className={clsx('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0', an ? 'bg-emerald-500/10' : 'bg-amber-500/12')}>
          {an ? <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> : <ShieldOff className="w-3.5 h-3.5 text-amber-400" />}
        </div>
        <span className="text-xs font-medium text-white/70">DNS-Schutz · Pi-hole</span>
        <span className={clsx('text-[11px]', an ? 'text-emerald-300/80' : 'text-amber-300')}>
          {an ? 'aktiv' : bis ? `pausiert bis ${bis} Uhr` : 'aus'}
        </span>
        <div className="ml-auto flex items-center gap-1">
          {an ? (
            <button
              onClick={() => umschalten.mutate({ an: false, minuten: 5 })}
              disabled={umschalten.isPending}
              className="flex items-center gap-1 text-[11px] text-white/60 hover:text-white px-2.5 py-1.5 min-h-[32px] rounded-lg hover:bg-white/[0.06] disabled:opacity-50"
            >
              <Pause className="w-3 h-3" /> 5 Min. pausieren
            </button>
          ) : (
            <button
              onClick={() => umschalten.mutate({ an: true })}
              disabled={umschalten.isPending}
              className="flex items-center gap-1 text-[11px] text-emerald-300 hover:text-emerald-200 px-2.5 py-1.5 min-h-[32px] rounded-lg hover:bg-white/[0.06] disabled:opacity-50"
            >
              <Play className="w-3 h-3" /> Einschalten
            </button>
          )}
        </div>
      </div>

      {error && !data ? (
        <p className="text-[12px] text-white/50 py-4 text-center">Pi-hole nicht erreichbar.</p>
      ) : !data ? (
        <p className="text-[12px] text-white/50 py-4 text-center">Lade …</p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <p className="text-3xl font-bold tabular-nums">{zahl(data.percentBlocked ?? 0, 1)} <span className="text-lg text-white/50">%</span></p>
            <p className="text-[11px] text-white/50 mt-0.5">geblockt · {ganz(data.blocked ?? 0)} von {ganz(data.total ?? 0)} Anfragen</p>
            <p className="text-[11px] text-white/50 mt-2">{ganz(data.clientsActive ?? 0)} aktive Clients · {ganz(data.gravity ?? 0)} Domains auf Listen</p>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-white/40 mb-1.5">Meist geblockt</p>
            <div className="space-y-1.5">
              {(data.topBlocked ?? []).length === 0 && <p className="text-[12px] text-white/50">Noch nichts geblockt.</p>}
              {(data.topBlocked ?? []).map(d => (
                <div key={d.name} className="min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="truncate text-white/70">{d.name}</span>
                    <span className="tabular-nums text-white/50 flex-shrink-0">{ganz(d.count)}</span>
                  </div>
                  <div className="h-1 rounded-full bg-white/[0.05] mt-0.5"><div className="h-full rounded-full bg-emerald-400/60" style={{ width: `${(d.count / max) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wide text-white/40 mb-1.5">Aktivste Clients</p>
            <div className="space-y-1.5">
              {(data.topClients ?? []).map(c => (
                <div key={c.ip} className="flex items-center justify-between gap-2 text-[12px] min-w-0">
                  <span className="truncate text-white/70" title={c.ip}>{c.name}</span>
                  <span className="tabular-nums text-white/50 flex-shrink-0">{ganz(c.count)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </GlassCard>
  );
}
