/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Download, Loader2, Play, Power, RotateCw, Square } from 'lucide-react';
import * as api from '@/lib/api';
import { useServerStore } from '@/stores/serverStore';

const KNOPF = 'p-2 rounded-lg text-white/45 hover:text-white hover:bg-white/[0.08] disabled:opacity-25 transition-colors';

/** Neustart, System-Updates und Dienste eines Servers. */
export function SteuerungPanel({ serverId }: { serverId: string }) {
  const name = useServerStore(s => s.servers.find(x => x.id === serverId)?.name ?? serverId);
  const qc = useQueryClient();
  const [suche, setSuche] = useState('');
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const key = ['steuerung', serverId];

  const { data, error, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => api.getSteuerung(serverId),
    // Nach einem Fehler schnell nachfragen: meist startet nur gerade etwas neu.
    refetchInterval: q => (q.state.status === 'error' || q.state.data?.updateLaeuft ? 4000 : 30000),
    retry: false,
  });

  const mut = useMutation({
    mutationFn: ({ tun }: { tun: () => Promise<unknown>; text: string }) => tun(),
    onSuccess: (_r, v) => {
      setMeldung({ ok: true, text: v.text });
      setTimeout(() => {
        qc.invalidateQueries({ queryKey: key });
        qc.invalidateQueries({ queryKey: ['steuerung-uebersicht'] });
      }, 1500);
    },
    onError: (e: Error) => setMeldung({ ok: false, text: e.message }),
  });
  const starte = (frage: string, text: string, tun: () => Promise<unknown>) => {
    if (window.confirm(frage)) mut.mutate({ tun, text });
  };

  if (isLoading) return <p className="py-6 text-center text-xs text-white/50">Frage den Server ab…</p>;
  if (!data) {
    const text = (error as Error | null)?.message ?? 'Nicht erreichbar';
    // 502/503/504 ohne Text: Dashboard oder Server sind kurz weg, etwa weil ein Update Docker neu startet.
    return (
      <p className="py-6 text-center text-xs text-amber-300">
        {/\b50[234]\b|fetch/i.test(text) ? 'Gerade nicht erreichbar, vermutlich startet etwas neu. Ich versuche es weiter …' : text}
      </p>
    );
  }

  const dienste = data.dienste.filter(d => d.name.toLowerCase().includes(suche.trim().toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button className="btn-glass py-2.5 flex items-center justify-center gap-2 text-sm disabled:opacity-40"
          disabled={data.updateLaeuft || mut.isPending}
          onClick={() => starte(`${data.pakete.length ? `${data.pakete.length} Updates` : 'Neue Updates'} auf „${name}“ einspielen? Dienste und Container können dabei kurz neu starten.`,
            'Updates laufen', () => api.serverUpdates(serverId))}>
          {data.updateLaeuft ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {data.updateLaeuft ? 'Updates laufen…' : data.pakete.length ? `${data.pakete.length} Updates einspielen` : 'Suchen und einspielen'}
        </button>
        <button className={clsx('btn-glass py-2.5 flex items-center justify-center gap-2 text-sm hover:text-red-300 disabled:opacity-40', data.neustartNoetig && '!border-amber-500/40')}
          disabled={data.updateLaeuft || mut.isPending}
          onClick={() => starte(`„${name}“ jetzt neu starten? Alles darauf ist für ein paar Minuten weg. Läuft darüber das Dashboard oder sein Zugang, ist es solange nicht erreichbar.`,
            'Neustart ausgelöst', () => api.serverNeustart(serverId))}>
          <Power className="w-4 h-4" /> Server neu starten{data.neustartNoetig && ' (nötig)'}
        </button>
      </div>

      {meldung && <p role="status" className={clsx('text-[12px]', meldung.ok ? 'text-emerald-300' : 'text-red-300')}>{meldung.ok ? '✓ ' : '⚠ '}{meldung.text}</p>}

      {data.protokoll && (
        <details open={data.updateLaeuft}>
          <summary className="text-[12px] text-white/50 cursor-pointer">Letzter Update-Lauf</summary>
          <pre className="mt-2 p-3 rounded-xl bg-black/30 text-[11px] text-white/65 whitespace-pre-wrap break-all">{data.protokoll}</pre>
        </details>
      )}

      <input className="glass-input w-full text-sm" placeholder={`Dienst suchen (${data.dienste.length})`} value={suche} onChange={e => setSuche(e.target.value)} />
      <ul className="max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
        {dienste.map(d => {
          const laeuft = d.aktiv === 'active';
          const aktion = (a: 'start' | 'stop' | 'restart', wort: string) =>
            starte(`${d.name} auf „${name}“ ${wort}?`, `${d.name}: ${wort} ausgelöst`, () => api.dienstAktion(serverId, d.name, a));
          return (
            <li key={d.name} className="flex items-center gap-2 py-1.5">
              <span className={clsx('w-2 h-2 rounded-full flex-shrink-0', d.aktiv === 'failed' ? 'bg-red-400' : d.unter === 'running' ? 'bg-emerald-400' : 'bg-white/20')} />
              <div className="flex-1 min-w-0">
                <div className="text-[13px] truncate">{d.name.replace(/\.service$/, '')}</div>
                <div className="text-[11px] text-white/40 truncate">{d.aktiv === 'failed' ? 'fehlgeschlagen' : d.text}</div>
              </div>
              {laeuft ? (
                <>
                  <button className={KNOPF} title="Neu starten" aria-label={`${d.name} neu starten`} onClick={() => aktion('restart', 'neu starten')}><RotateCw className="w-3.5 h-3.5" /></button>
                  <button className={clsx(KNOPF, 'hover:!text-red-300')} title="Stoppen" aria-label={`${d.name} stoppen`} onClick={() => aktion('stop', 'stoppen')}><Square className="w-3.5 h-3.5" /></button>
                </>
              ) : (
                <button className={KNOPF} title="Starten" aria-label={`${d.name} starten`} onClick={() => aktion('start', 'starten')}><Play className="w-3.5 h-3.5" /></button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
