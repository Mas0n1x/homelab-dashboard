/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  AlertTriangle, Calendar, Check, Clock, ExternalLink, Github, Inbox, ListPlus, Loader2, Mail,
  MessageSquare, Package, RefreshCw, RotateCcw, ShieldAlert, UserPlus, type LucideIcon,
} from 'lucide-react';
import { PageTransition } from '@/components/ui/PageTransition';
import { PageHeader } from '@/components/ui/PageHeader';
import { GlassCard } from '@/components/ui/GlassCard';
import { Tabs } from '@/components/ui/Tabs';
import { formatTimeAgo, formatDateTime } from '@/lib/formatters';
import * as z from '@/lib/zentrale';

const ARTEN: Record<z.EintragArt, { label: string; icon: LucideIcon; tint: string }> = {
  alarm: { label: 'Alarme', icon: AlertTriangle, tint: 'bg-red-500/10 border-red-500/20 text-red-400' },
  kuendigung: { label: 'Kündigungen', icon: ShieldAlert, tint: 'bg-red-500/10 border-red-500/20 text-red-400' },
  anfrage: { label: 'Anfragen', icon: UserPlus, tint: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' },
  bestellung: { label: 'Bestellungen', icon: Package, tint: 'bg-amber-500/10 border-amber-500/20 text-amber-400' },
  termin: { label: 'Termine', icon: Calendar, tint: 'bg-sky-500/10 border-sky-500/20 text-sky-400' },
  ticket: { label: 'Tickets', icon: MessageSquare, tint: 'bg-violet-500/10 border-violet-500/20 text-violet-400' },
  github: { label: 'GitHub', icon: Github, tint: 'bg-white/[0.05] border-white/10 text-white/70' },
  mail: { label: 'Mails', icon: Mail, tint: 'bg-indigo-500/10 border-indigo-500/20 text-indigo-300' },
};

/** Zeitpunkte für „später“, jeweils morgens um 8 Uhr (heute Abend: 18 Uhr). */
function spaeterOptionen() {
  const um = (tage: number, stunde: number) => {
    const d = new Date();
    d.setDate(d.getDate() + tage);
    d.setHours(stunde, 0, 0, 0);
    return d;
  };
  const montag = (8 - new Date().getDay()) % 7 || 7;
  return [
    { label: 'Heute Abend', zeit: um(0, 18) },
    { label: 'Morgen früh', zeit: um(1, 8) },
    { label: 'In 3 Tagen', zeit: um(3, 8) },
    { label: 'Nächsten Montag', zeit: um(montag, 8) },
  ].filter(o => o.zeit > new Date());
}

type Ansicht = z.Eintrag['status'];

export default function PosteingangPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isFetching, error } = useQuery({ queryKey: ['posteingang'], queryFn: () => z.getPosteingang(), refetchInterval: 120000 });
  const [ansicht, setAnsicht] = useState<Ansicht>('offen');
  const [art, setArt] = useState<z.EintragArt | null>(null);
  const [meldung, setMeldung] = useState('');

  const neuLaden = useMutation({
    mutationFn: () => z.getPosteingang(true),
    onSuccess: (neu) => queryClient.setQueryData(['posteingang'], neu),
  });
  const aktion = useMutation({
    mutationFn: async ({ e, was, bis }: { e: z.Eintrag; was: 'erledigt' | 'spaeter' | 'zurueck' | 'aufgabe'; bis?: string }) => {
      if (was !== 'aufgabe') return z.setEintrag(e.ref, was, bis);
      await z.neueAufgabe({
        title: e.titel,
        notes: [e.quelle, e.wer, e.text, e.extern].filter(Boolean).join('\n'),
        project: e.projekt,
      });
      // Alarme verschwinden nie ganz, sie kommen nach einer Woche wieder.
      if (e.art === 'alarm') return z.setEintrag(e.ref, 'spaeter', new Date(Date.now() + 7 * 86400000).toISOString());
      return z.setEintrag(e.ref, 'erledigt');
    },
    onSuccess: (_r, { was }) => {
      setMeldung(was === 'aufgabe' ? 'Als Aufgabe angelegt' : '');
      queryClient.invalidateQueries({ queryKey: ['posteingang'] });
    },
    onError: (e: Error) => setMeldung(e.message),
  });

  const alle = data?.items ?? [];
  const inAnsicht = alle.filter(i => i.status === ansicht);
  const sichtbar = art ? inAnsicht.filter(i => i.art === art) : inAnsicht;
  const anzahl = (s: Ansicht) => alle.filter(i => i.status === s).length;

  return (
    <PageTransition>
      <PageHeader
        title="Posteingang"
        subtitle="Alles, was auf dich wartet"
        icon={<Inbox className="w-5 h-5" />}
        actions={
          <button onClick={() => neuLaden.mutate()} disabled={neuLaden.isPending} className="btn-glass text-xs flex items-center gap-1.5">
            <RefreshCw className={clsx('w-3.5 h-3.5', (neuLaden.isPending || isFetching) && 'animate-spin')} /> Aktualisieren
          </button>
        }
      />

      <div className="space-y-4">
        <Tabs
          tabs={[
            { id: 'offen', label: 'Offen', count: anzahl('offen') },
            { id: 'spaeter', label: 'Später', count: anzahl('spaeter') },
            { id: 'erledigt', label: 'Erledigt', count: anzahl('erledigt') },
          ]}
          activeTab={ansicht}
          onChange={(id) => { setAnsicht(id as Ansicht); setArt(null); }}
        />

        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(ARTEN) as z.EintragArt[]).map(a => {
            const n = inAnsicht.filter(i => i.art === a).length;
            if (!n) return null;
            return (
              <button
                key={a}
                onClick={() => setArt(art === a ? null : a)}
                aria-pressed={art === a}
                className={clsx('text-xs px-3 py-1.5 rounded-full border transition-colors', art === a ? 'bg-accent/15 border-accent/30 text-white' : 'border-white/[0.07] text-white/60 hover:text-white/85')}
              >
                {ARTEN[a].label} <span className="tabular-nums text-white/45">{n}</span>
              </button>
            );
          })}
        </div>

        {meldung && <p role="status" className="text-xs text-white/70">{meldung}</p>}

        <GlassCard>
          {isLoading ? (
            <p className="flex items-center gap-2 text-sm text-white/55 py-6 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> Lade alle Quellen …</p>
          ) : error ? (
            <p className="text-sm text-red-400 py-6 text-center">{(error as Error).message}</p>
          ) : !sichtbar.length ? (
            <p className="text-sm text-white/55 py-8 text-center">{ansicht === 'offen' ? 'Alles erledigt. Nichts wartet auf dich.' : 'Hier ist nichts.'}</p>
          ) : (
            <ul className="divide-y divide-white/[0.05]">
              {sichtbar.map(e => {
                const { icon: Icon, tint } = ARTEN[e.art];
                return (
                  <li key={e.ref} className="flex flex-col md:flex-row md:items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className={clsx('w-9 h-9 rounded-xl border flex items-center justify-center flex-shrink-0', tint)}><Icon className="w-4 h-4" /></div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{e.titel}</p>
                        <p className="text-[12px] text-white/50 truncate">
                          {[e.quelle, e.wer, e.zeit && formatTimeAgo(e.zeit), e.status === 'spaeter' && e.bis && `bis ${formatDateTime(e.bis)}`].filter(Boolean).join(' · ')}
                        </p>
                        {e.text && <p className="text-xs text-white/65 mt-0.5 line-clamp-1">{e.text}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0 pl-12 md:pl-0">
                      {e.href && <Link href={e.href} className="btn-glass text-xs">Öffnen</Link>}
                      {e.extern && (
                        <a href={e.extern} target="_blank" rel="noopener noreferrer" className="btn-glass text-xs flex items-center gap-1">Öffnen <ExternalLink className="w-3 h-3" /></a>
                      )}
                      {e.status === 'offen' ? (
                        <>
                          <button onClick={() => aktion.mutate({ e, was: 'aufgabe' })} disabled={aktion.isPending} className="btn-glass text-xs" title="Als Aufgabe anlegen" aria-label="Als Aufgabe anlegen">
                            <ListPlus className="w-4 h-4" />
                          </button>
                          <label className="relative btn-glass text-xs cursor-pointer" title="Später erinnern">
                            <Clock className="w-4 h-4" />
                            <select
                              aria-label="Später erinnern"
                              value=""
                              onChange={ev => ev.target.value && aktion.mutate({ e, was: 'spaeter', bis: ev.target.value })}
                              className="absolute inset-0 opacity-0 cursor-pointer"
                            >
                              <option value="">Später …</option>
                              {spaeterOptionen().map(o => <option key={o.label} value={o.zeit.toISOString()}>{o.label}</option>)}
                            </select>
                          </label>
                          {e.art !== 'alarm' && (
                            <button onClick={() => aktion.mutate({ e, was: 'erledigt' })} disabled={aktion.isPending} className="btn-glass text-xs" title="Erledigt" aria-label="Erledigt">
                              <Check className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      ) : (
                        <button onClick={() => aktion.mutate({ e, was: 'zurueck' })} disabled={aktion.isPending} className="btn-glass text-xs flex items-center gap-1">
                          <RotateCcw className="w-3.5 h-3.5" /> Zurückholen
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>

        {!!data?.fehler.length && (
          <p className="text-xs text-amber-400/80">Nicht abrufbar: {data.fehler.map(f => `${f.quelle} (${f.error})`).join(', ')}</p>
        )}
      </div>
    </PageTransition>
  );
}
