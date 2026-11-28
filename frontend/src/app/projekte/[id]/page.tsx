/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  ArrowLeft, Boxes, Bug, Clock, Euro, ExternalLink, GitBranch, Link2, ListChecks, Loader2, Pencil, Plus, Trash2,
} from 'lucide-react';
import { PageTransition } from '@/components/ui/PageTransition';
import { PageHeader } from '@/components/ui/PageHeader';
import { Karte, Kennzahl, Leer } from '@/components/zentrale/Feld';
import { ProjektModal } from '@/components/zentrale/ProjektModal';
import { formatDate, formatTimeAgo, zahl } from '@/lib/formatters';
import * as z from '@/lib/zentrale';

const PUNKT = { online: 'bg-emerald-400', offline: 'bg-red-400', unbekannt: 'bg-white/30' };
const STAND = { online: 'online', offline: 'offline', unbekannt: 'ungeprüft' };
const CI: Record<string, { label: string; cls: string }> = {
  success: { label: 'CI grün', cls: 'text-emerald-400 border-emerald-500/25 bg-emerald-500/10' },
  failure: { label: 'CI rot', cls: 'text-red-400 border-red-500/25 bg-red-500/10' },
  running: { label: 'CI läuft', cls: 'text-amber-400 border-amber-500/25 bg-amber-500/10' },
};

export default function ProjektPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: p, error } = useQuery({ queryKey: ['projekt', id], queryFn: () => z.getProjekt(id), refetchInterval: 60000 });
  const fehler = useMutation({ mutationFn: () => z.getProjektFehler(id) });
  const [bearbeiten, setBearbeiten] = useState(false);
  const [aufgabe, setAufgabe] = useState('');

  const anlegen = useMutation({
    mutationFn: () => z.neueAufgabe({ title: aufgabe.trim(), project: p!.name }),
    onSuccess: () => { setAufgabe(''); queryClient.invalidateQueries({ queryKey: ['projekt', id] }); },
  });
  const loeschen = useMutation({
    mutationFn: () => z.deleteProjekt(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['projekte'] }); router.push('/projekte'); },
  });

  if (error) return <p className="text-sm text-red-400">{(error as Error).message}</p>;
  if (!p) return <p className="flex items-center gap-2 text-sm text-white/55 py-8 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> Lade Projekt …</p>;

  const online = p.services.filter(s => s.state === 'online').length;
  const gewinn = p.money.einnahmen - p.money.ausgaben;

  return (
    <PageTransition>
      <Link href="/projekte" className="inline-flex items-center gap-1.5 text-xs text-white/55 hover:text-white/80 mb-3"><ArrowLeft className="w-3.5 h-3.5" /> Alle Projekte</Link>
      <PageHeader
        title={p.name}
        subtitle={p.description}
        icon={<span className="w-4 h-4 rounded-full" style={{ background: p.color }} />}
        actions={
          <>
            <button onClick={() => setBearbeiten(true)} className="btn-glass text-xs flex items-center gap-1.5"><Pencil className="w-3.5 h-3.5" /> Bearbeiten</button>
            <button onClick={() => confirm(`Projekt „${p.name}“ löschen? Container, Aufgaben und Buchungen bleiben erhalten.`) && loeschen.mutate()} className="btn-danger text-xs" aria-label="Projekt löschen"><Trash2 className="w-3.5 h-3.5" /></button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Kennzahl icon={Boxes} tint="bg-sky-500/10 border-sky-500/20 text-sky-400" label="Dienste online" wert={p.services.length ? `${online}/${p.services.length}` : '–'} hinweis={p.compose.length ? p.compose.join(', ') : 'Keine Container-Gruppe gewählt'} />
        <Kennzahl icon={ListChecks} tint="bg-violet-500/10 border-violet-500/20 text-violet-400" label="Offene Aufgaben" wert={String(p.tasks.length)} hinweis={`${p.tasks.filter(t => t.status === 'in_progress').length} in Arbeit`} />
        <Kennzahl icon={Clock} tint="bg-amber-500/10 border-amber-500/20 text-amber-400" label="Stunden im Monat" wert={zahl(p.hoursMonth)} hinweis="aus der Zeiterfassung" />
        <Kennzahl icon={Euro} tint="bg-emerald-500/10 border-emerald-500/20 text-emerald-400" label="Ergebnis im Jahr" wert={z.euro(gewinn)} hinweis={`${z.euro(p.money.einnahmen)} rein · ${z.euro(p.money.ausgaben)} raus`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Karte titel="Dienste" icon={Boxes}>
          {!p.services.length ? <Leer>Wähle beim Bearbeiten eine Container-Gruppe aus.</Leer> : (
            <ul className="divide-y divide-white/[0.05] max-h-72 overflow-y-auto">
              {p.services.map(s => (
                <li key={`${s.serverId}:${s.serviceId}`} className="flex items-center gap-2.5 py-2">
                  <span className={clsx('w-2 h-2 rounded-full flex-shrink-0', PUNKT[s.state])} />
                  <span className="text-sm truncate">{s.name}</span>
                  <span className="text-[12px] text-white/45 ml-auto whitespace-nowrap">{STAND[s.state]} · {s.server}</span>
                  {s.url && /^https?:/.test(s.url) && <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`${s.name} öffnen`} className="text-white/45 hover:text-white"><ExternalLink className="w-3.5 h-3.5" /></a>}
                </li>
              ))}
            </ul>
          )}
        </Karte>

        <Karte titel="Code" icon={GitBranch}>
          {!p.repoData.length ? <Leer>Trage beim Bearbeiten ein GitHub-Repo ein.</Leer> : (
            <div className="space-y-4 max-h-72 overflow-y-auto">
              {p.repoData.map(r => (
                <div key={r.name}>
                  <div className="flex items-center gap-2 mb-1">
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium truncate hover:underline">{r.name}</a>
                    {r.ci && CI[r.ci.status] && <a href={r.ci.url} target="_blank" rel="noopener noreferrer" className={clsx('text-[11px] px-2 py-0.5 rounded-full border', CI[r.ci.status].cls)}>{CI[r.ci.status].label}</a>}
                    {!!r.issues?.length && <span className="text-[11px] text-white/50 ml-auto whitespace-nowrap">{r.issues.length} offen</span>}
                  </div>
                  {r.error && <p className="text-xs text-amber-400/80">{r.error}</p>}
                  <ul>
                    {r.commits?.slice(0, 5).map(c => (
                      <li key={c.sha} className="flex items-center gap-2 text-xs py-0.5">
                        <a href={c.url} target="_blank" rel="noopener noreferrer" className="font-mono text-white/45 hover:text-white">{c.sha}</a>
                        <span className="truncate text-white/75">{c.message}</span>
                        <span className="ml-auto text-white/40 whitespace-nowrap">{formatTimeAgo(c.at)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Karte>

        <Karte titel="Aufgaben" icon={ListChecks} aktion={<Link href="/tasks" className="text-xs text-white/55 hover:text-white">Zum Board</Link>}>
          <form className="flex gap-2 mb-2" onSubmit={e => { e.preventDefault(); if (aufgabe.trim()) anlegen.mutate(); }}>
            <input className="glass-input flex-1 min-w-0 text-sm" placeholder="Neue Aufgabe …" aria-label="Neue Aufgabe" value={aufgabe} onChange={e => setAufgabe(e.target.value)} />
            <button type="submit" disabled={!aufgabe.trim() || anlegen.isPending} className="btn-glass disabled:opacity-40" aria-label="Aufgabe anlegen"><Plus className="w-4 h-4" /></button>
          </form>
          {!p.tasks.length ? <Leer>Nichts offen.</Leer> : (
            <ul className="divide-y divide-white/[0.05] max-h-56 overflow-y-auto">
              {p.tasks.map(t => (
                <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="truncate">{t.title}</span>
                  {t.due_date && <span className="ml-auto text-[12px] text-white/45 whitespace-nowrap">{formatDate(t.due_date)}</span>}
                </li>
              ))}
            </ul>
          )}
        </Karte>

        <Karte titel="Geld" icon={Euro} aktion={<Link href="/geld" className="text-xs text-white/55 hover:text-white">Alle Buchungen</Link>}>
          {!p.money.posten.length ? <Leer>Noch nichts gebucht. Ordne auf der Geld-Seite Buchungen diesem Projekt zu.</Leer> : (
            <ul className="divide-y divide-white/[0.05] max-h-64 overflow-y-auto">
              {p.money.posten.map((b, i) => (
                <li key={i} className="flex items-center gap-2 py-2 text-sm">
                  <span className="truncate">{b.title}</span>
                  <span className="ml-auto text-[12px] text-white/45 whitespace-nowrap">{formatDate(b.date)}</span>
                  <span className={clsx('tabular-nums whitespace-nowrap', b.type === 'einnahme' ? 'text-emerald-400' : 'text-white/70')}>{b.type === 'einnahme' ? '+' : '−'}{z.euro(b.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Karte>

        <Karte titel="Links" icon={Link2}>
          {!p.links.length ? <Leer>Noch keine Links.</Leer> : (
            <ul className="grid sm:grid-cols-2 gap-2">
              {p.links.map(l => (
                <li key={l.url}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-sm hover:bg-white/[0.05]">
                    <span className="truncate">{l.label || l.url.replace(/^https?:\/\//, '')}</span>
                    <ExternalLink className="w-3.5 h-3.5 ml-auto flex-shrink-0 text-white/45" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Karte>

        <Karte titel="Fehler in den Logs" icon={Bug} aktion={
          <button onClick={() => fehler.mutate()} disabled={fehler.isPending || !p.services.length} className="btn-glass text-xs flex items-center gap-1.5 disabled:opacity-40">
            {fehler.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Logs prüfen
          </button>
        }>
          {fehler.isError && <p className="text-xs text-red-400">{(fehler.error as Error).message}</p>}
          {!fehler.data ? <Leer>Durchsucht die letzten 300 Zeilen jedes Containers.</Leer> : (
            <>
              {!fehler.data.errors.length && fehler.data.containers > fehler.data.nichtLesbar.length && (
                <Leer>Keine Fehlerzeilen in {fehler.data.containers - fehler.data.nichtLesbar.length} Containern.</Leer>
              )}
              {!fehler.data.containers && <Leer>Zu diesen Diensten gibt es keine Container.</Leer>}
              <ul className="space-y-2 max-h-64 overflow-y-auto">
                {fehler.data.errors.map((f, i) => (
                  <li key={i} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
                    <p className="text-[12px] text-white/50">{f.container} · {f.count}×</p>
                    <p className="text-xs font-mono text-white/80 break-all line-clamp-3">{f.last}</p>
                  </li>
                ))}
              </ul>
              {!!fehler.data.nichtLesbar.length && <p className="text-xs text-amber-400/80 mt-2">Nicht lesbar: {fehler.data.nichtLesbar.join(', ')}</p>}
            </>
          )}
        </Karte>
      </div>

      {bearbeiten && <ProjektModal projekt={p} onClose={() => setBearbeiten(false)} />}
    </PageTransition>
  );
}
