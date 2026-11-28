/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  ArrowDownCircle, ArrowUpCircle, BarChart3, Check, Euro, FileText, Gauge, List, Loader2, Pencil, PiggyBank, PieChart, Plus, Repeat, Scale, Trash2,
} from 'lucide-react';
import { PageTransition } from '@/components/ui/PageTransition';
import { PageHeader } from '@/components/ui/PageHeader';
import { GlassCard } from '@/components/ui/GlassCard';
import { Karte, Kennzahl, Leer } from '@/components/zentrale/Feld';
import { MonatsChart } from '@/components/zentrale/MonatsChart';
import { BuchungModal } from '@/components/zentrale/BuchungModal';
import { formatDate } from '@/lib/formatters';
import * as z from '@/lib/zentrale';

const RHYTHMUS = { einmalig: 'einmalig', monatlich: 'monatlich', jaehrlich: 'jährlich' };

function Grenze({ label, wert, grenze }: { label: string; wert: number; grenze: number }) {
  const anteil = Math.min(100, (wert / grenze) * 100);
  const stufe = anteil >= 100 ? 'bg-red-400' : anteil >= 80 ? 'bg-amber-400' : 'bg-emerald-400';
  return (
    <div>
      <div className="flex justify-between gap-2 text-xs mb-1">
        <span className="text-white/65">{label}</span>
        <span className="tabular-nums whitespace-nowrap">{z.euro(wert)} / {grenze.toLocaleString('de-DE')} €</span>
      </div>
      <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden" role="meter" aria-label={label} aria-valuenow={Math.round(anteil)} aria-valuemin={0} aria-valuemax={100}>
        <div className={clsx('h-full rounded-full', stufe)} style={{ width: `${anteil}%` }} />
      </div>
      {anteil >= 80 && <p className="text-[12px] text-amber-400/90 mt-1">{anteil >= 100 ? 'Grenze überschritten' : 'Du näherst dich der Grenze'}</p>}
    </div>
  );
}

export default function GeldPage() {
  const queryClient = useQueryClient();
  const dieses = new Date().getFullYear();
  const [jahr, setJahr] = useState(dieses);
  const { data: g, error } = useQuery({ queryKey: ['geld', jahr], queryFn: () => z.getGeld(jahr), placeholderData: keepPreviousData });
  const [modal, setModal] = useState<z.Buchung | 'neu' | null>(null);

  const neuLaden = () => queryClient.invalidateQueries({ queryKey: ['geld'] });
  const loeschen = useMutation({ mutationFn: z.deleteBuchung, onSuccess: neuLaden });
  const bezahlt = useMutation({ mutationFn: z.setBezahlt, onSuccess: neuLaden });
  const ruecklage = useMutation({ mutationFn: z.setRuecklage, onSuccess: neuLaden });

  return (
    <PageTransition>
      <PageHeader
        title="Geld"
        subtitle="Einnahmen gegen Ausgaben, nach Zahlungsdatum"
        icon={<Euro className="w-5 h-5" />}
        actions={
          <>
            <select aria-label="Jahr" className="glass-input text-xs py-1.5" value={jahr} onChange={e => setJahr(Number(e.target.value))}>
              {[0, 1, 2].map(i => <option key={i} value={dieses - i}>{dieses - i}</option>)}
            </select>
            <button onClick={() => setModal('neu')} className="btn-primary text-xs flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Buchung</button>
          </>
        }
      />

      {error && <p className="text-sm text-red-400">{(error as Error).message}</p>}
      {!g && !error && <p className="flex items-center gap-2 text-sm text-white/55 py-8 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> Rechne alle Quellen zusammen …</p>}

      {g && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kennzahl icon={ArrowDownCircle} tint="bg-sky-500/10 border-sky-500/20 text-sky-400" label="Einnahmen" wert={z.euro(g.einnahmen)} hinweis={`Vorjahr ${z.euro(g.vorjahrEinnahmen)}`} />
            <Kennzahl icon={ArrowUpCircle} tint="bg-orange-500/10 border-orange-500/20 text-orange-400" label="Ausgaben" wert={z.euro(g.ausgaben)} hinweis={`${z.euro(g.fixMonat)} fest je Monat`} />
            <Kennzahl icon={Scale} tint="bg-emerald-500/10 border-emerald-500/20 text-emerald-400" label="Ergebnis" wert={z.euro(g.gewinn)} hinweis={g.gewinn >= 0 ? 'Überschuss' : 'Verlust'} />
            <Kennzahl icon={PiggyBank} tint="bg-violet-500/10 border-violet-500/20 text-violet-400" label="Steuerrücklage" wert={z.euro(g.ruecklage)} hinweis={`${g.einstellungen.ruecklageProzent} % vom Überschuss, Schätzwert`} />
          </div>

          <Karte titel={`Verlauf ${g.jahr}`} icon={BarChart3}>
            <MonatsChart daten={g.monate} />
          </Karte>

          <div className="grid gap-4 lg:grid-cols-2">
            <Karte titel="Kleinunternehmergrenze" icon={Gauge}>
              <div className="space-y-3">
                <Grenze label={`Einnahmen ${g.jahr - 1} (höchstens)`} wert={g.vorjahrEinnahmen} grenze={g.grenzen.vorjahr} />
                <Grenze label={`Einnahmen ${g.jahr} (zählt fürs Folgejahr)`} wert={g.einnahmen} grenze={g.grenzen.vorjahr} />
                <p className="text-[12px] text-white/50">Im laufenden Jahr gilt zusätzlich die Obergrenze von {g.grenzen.laufend.toLocaleString('de-DE')} € (§ 19 UStG).</p>
                <label className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.05] text-xs text-white/65">
                  Rücklage in Prozent
                  <input type="number" min={0} max={90} key={g.einstellungen.ruecklageProzent} defaultValue={g.einstellungen.ruecklageProzent} className="glass-input w-20 text-right"
                    onBlur={e => Number(e.target.value) !== g.einstellungen.ruecklageProzent && ruecklage.mutate(Number(e.target.value))} />
                </label>
                {ruecklage.isError && <p className="text-xs text-red-400">{(ruecklage.error as Error).message}</p>}
              </div>
            </Karte>

            <Karte titel="Ausgaben nach Kategorie" icon={PieChart}>
              {!g.kategorien.length ? <Leer>Noch keine Ausgaben.</Leer> : (
                <ul className="space-y-2.5">
                  {g.kategorien.slice(0, 7).map(k => (
                    <li key={k.name}>
                      <div className="flex justify-between text-xs mb-1"><span className="text-white/70">{k.name}</span><span className="tabular-nums">{z.euro(k.amount)}</span></div>
                      <div className="h-1.5 rounded-full bg-white/[0.07]"><div className="h-full rounded-full" style={{ width: `${(k.amount / g.kategorien[0].amount) * 100}%`, background: '#d95926' }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </Karte>

            <Karte titel="Offene Rechnungen" icon={FileText}>
              {!g.offen.length ? <Leer>Keine offenen Rechnungen.</Leer> : (
                <ul className="divide-y divide-white/[0.05] max-h-64 overflow-y-auto">
                  {g.offen.map(r => (
                    <li key={r.id} className="flex items-center gap-2 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate">{r.number} · {r.customer}</p>
                        {r.dueAt && <p className={clsx('text-[12px]', r.overdue ? 'text-red-400' : 'text-white/45')}>{r.overdue ? 'überfällig seit' : 'fällig'} {formatDate(r.dueAt)}</p>}
                      </div>
                      <span className="ml-auto tabular-nums whitespace-nowrap">{z.euro(r.amount)}</span>
                      {r.source === 'eigen' && (
                        <button onClick={() => confirm(`${r.number} heute als bezahlt buchen?`) && bezahlt.mutate(r.id)} className="btn-glass text-xs" title="Als bezahlt markieren" aria-label="Als bezahlt markieren"><Check className="w-3.5 h-3.5" /></button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Karte>

            <Karte titel="Wiederkehrende und eigene Buchungen" icon={Repeat}>
              {!g.buchungen.length ? <Leer>Trage hier Domains, Abos und Einnahmen ein, die keine Quelle kennt.</Leer> : (
                <ul className="divide-y divide-white/[0.05] max-h-64 overflow-y-auto">
                  {g.buchungen.map(b => (
                    <li key={b.id} className="flex items-center gap-2 py-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate">{b.title}</p>
                        <p className="text-[12px] text-white/45">{b.category} · {RHYTHMUS[b.interval]} · {formatDate(b.date)}</p>
                      </div>
                      <span className={clsx('ml-auto tabular-nums whitespace-nowrap', b.type === 'einnahme' ? 'text-emerald-400' : 'text-white/75')}>{b.type === 'einnahme' ? '+' : '−'}{z.euro(b.amount)}</span>
                      <button onClick={() => setModal(b)} className="text-white/45 hover:text-white p-1" aria-label={`${b.title} bearbeiten`}><Pencil className="w-3.5 h-3.5" /></button>
                      <button onClick={() => confirm(`„${b.title}“ löschen?`) && loeschen.mutate(b.id)} className="text-white/45 hover:text-red-400 p-1" aria-label={`${b.title} löschen`}><Trash2 className="w-3.5 h-3.5" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </Karte>
          </div>

          <Karte titel="Letzte Bewegungen" icon={List}>
            {!g.posten.length ? <Leer>Noch keine Bewegungen in {g.jahr}.</Leer> : (
              <ul className="divide-y divide-white/[0.05] max-h-80 overflow-y-auto">
                {g.posten.map((p, i) => (
                  <li key={i} className="flex items-center gap-3 py-2 text-sm">
                    <span className="text-[12px] text-white/45 tabular-nums w-20 flex-shrink-0">{formatDate(p.date)}</span>
                    <span className="truncate">{p.title}</span>
                    <span className="hidden sm:inline text-[12px] text-white/40 ml-auto">{p.category}</span>
                    <span className={clsx('tabular-nums whitespace-nowrap ml-auto sm:ml-0 sm:w-28 text-right', p.type === 'einnahme' ? 'text-emerald-400' : 'text-white/75')}>{p.type === 'einnahme' ? '+' : '−'}{z.euro(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Karte>

          <GlassCard>
            <p className="text-xs text-white/55">
              Quellen: {g.quellen.map(q => `${q.name} ${q.status === 'fehler' ? `nicht erreichbar (${q.error})` : q.status === 'aus' ? 'nicht verbunden' : `(${q.count})`}`).join(' · ')}
            </p>
            <p className="text-[12px] text-white/40 mt-1">Etsy zählt vor Gebühren, SaleNet ohne Abo-Folgezahlungen. Beides kannst du als eigene Buchung ergänzen. Kein Ersatz für die Steuererklärung.</p>
          </GlassCard>
        </div>
      )}

      {modal && <BuchungModal buchung={modal === 'neu' ? null : modal} onClose={() => setModal(null)} />}
    </PageTransition>
  );
}
