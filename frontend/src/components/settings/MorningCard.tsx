/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Loader2, Sun } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import { SectionHeader, SettingRow, Toggle } from './ui';
import * as z from '@/lib/zentrale';

export function MorningCard() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ['morningReport'], queryFn: z.getMorgenbericht });
  const [entwurf, setEntwurf] = useState<z.Morgenbericht | null>(null);
  const cfg = entwurf ?? data;

  const speichern = useMutation({
    mutationFn: () => z.setMorgenbericht(cfg!),
    onSuccess: (neu) => { queryClient.setQueryData(['morningReport'], neu); setEntwurf(null); },
  });
  const vorschau = useMutation({ mutationFn: z.getBerichtVorschau });
  const senden = useMutation({ mutationFn: z.sendeMorgenbericht });

  if (!cfg) return null;
  const aendere = (teil: Partial<z.Morgenbericht>) => setEntwurf({ ...cfg, ...teil });
  const fehler = (speichern.error || vorschau.error || senden.error) as Error | null;

  return (
    <GlassCard>
      <div className="relative z-10">
        <SectionHeader
          icon={Sun}
          tint="bg-orange-500/10 border-orange-500/20 text-orange-400"
          title="Morgenbericht"
          desc="Einnahmen, Offenes, Termine, Aufgaben und Probleme in einer Nachricht"
          action={
            <button onClick={() => speichern.mutate()} disabled={!entwurf || speichern.isPending} className="btn-primary text-xs flex items-center gap-1.5 disabled:opacity-40">
              {speichern.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Speichern
            </button>
          }
        />

        <SettingRow title="Jeden Morgen senden" desc={cfg.lastSent ? `Zuletzt am ${new Date(cfg.lastSent).toLocaleDateString('de-DE')}` : 'Noch nie gesendet'}>
          <div className="flex items-center gap-2">
            <input type="time" aria-label="Uhrzeit des Morgenberichts" className="glass-input w-28" value={cfg.at} disabled={!cfg.enabled} onChange={e => aendere({ at: e.target.value })} />
            <Toggle on={cfg.enabled} onClick={() => aendere({ enabled: !cfg.enabled })} />
          </div>
        </SettingRow>
        <SettingRow title="Einnahmen nennen" desc="Abschalten, wenn im Kanal andere mitlesen">
          <Toggle on={cfg.money} onClick={() => aendere({ money: !cfg.money })} />
        </SettingRow>
        <SettingRow title="Kanäle" desc={cfg.channels.length ? 'Nur an die ausgewählten' : 'Ohne Auswahl an alle aktiven'} last>
          <div className="flex flex-wrap gap-1.5 sm:justify-end">
            {cfg.available.map(k => {
              const id = String(k.id);
              const an = cfg.channels.includes(id);
              return (
                <button key={id} type="button" aria-pressed={an} onClick={() => aendere({ channels: an ? cfg.channels.filter(c => c !== id) : [...cfg.channels, id] })}
                  className={clsx('text-xs px-3 py-1.5 rounded-lg border', an ? 'bg-accent/15 border-accent/30 text-white' : 'border-white/[0.07] text-white/60')}>
                  {k.name}
                </button>
              );
            })}
            {!cfg.available.length && <span className="text-xs text-white/50">Noch kein Kanal angelegt</span>}
          </div>
        </SettingRow>

        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={() => vorschau.mutate()} disabled={vorschau.isPending} className="btn-glass text-xs flex items-center justify-center gap-1.5">
            {vorschau.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Vorschau
          </button>
          <button onClick={() => confirm('Den Morgenbericht jetzt an die gespeicherten Kanäle schicken?') && senden.mutate()} disabled={senden.isPending || !!entwurf} className="btn-glass text-xs flex items-center justify-center gap-1.5 disabled:opacity-40">
            {senden.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Jetzt senden
          </button>
        </div>
        {senden.data && <p role="status" className="text-xs text-emerald-400 mt-2">An {senden.data.sent} von {senden.data.total} Kanälen gesendet</p>}
        {fehler && <p className="text-xs text-red-400 mt-2">{fehler.message}</p>}
        {vorschau.data && (
          <div className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
            <p className="text-sm font-medium mb-1.5">{vorschau.data.title}</p>
            <p className="text-xs text-white/70 whitespace-pre-wrap">{vorschau.data.message.replaceAll('**', '')}</p>
          </div>
        )}
      </div>
    </GlassCard>
  );
}
