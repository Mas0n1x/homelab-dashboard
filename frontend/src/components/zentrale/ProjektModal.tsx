/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Feld } from './Feld';
import * as z from '@/lib/zentrale';

const FARBEN = ['#6366f1', '#3987e5', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#14b8a6'];
const QUELLEN = [{ id: 'salenet', label: 'SaleNet' }, { id: 'etsy', label: 'Etsy' }, { id: 'portfolio', label: 'Portfolio' }];

const linksAlsText = (links: z.Link_[]) => links.map(l => (l.label ? `${l.label} | ${l.url}` : l.url)).join('\n');
const textAlsLinks = (text: string) => text.split('\n').map(s => s.trim()).filter(Boolean).map(zeile => {
  const i = zeile.lastIndexOf('|');
  return i < 0 ? { label: '', url: zeile } : { label: zeile.slice(0, i).trim(), url: zeile.slice(i + 1).trim() };
});

export function ProjektModal({ projekt, onClose, onSaved }: { projekt: (z.ProjektEingabe & { id: string }) | null; onClose: () => void; onSaved?: (id: string) => void }) {
  const queryClient = useQueryClient();
  const { data: compose } = useQuery({ queryKey: ['composeAuswahl'], queryFn: z.getComposeAuswahl });
  const [form, setForm] = useState({
    name: projekt?.name ?? '',
    description: projekt?.description ?? '',
    color: projekt?.color ?? FARBEN[0],
    compose: projekt?.compose ?? [],
    sources: projekt?.sources ?? [],
    repos: (projekt?.repos ?? []).join('\n'),
    links: linksAlsText(projekt?.links ?? []),
  });
  const setze = (teil: Partial<typeof form>) => setForm(f => ({ ...f, ...teil }));
  const umschalten = (liste: string[], wert: string) => (liste.includes(wert) ? liste.filter(x => x !== wert) : [...liste, wert]);

  const speichern = useMutation({
    mutationFn: () => z.saveProjekt({
      ...form,
      repos: form.repos.split(/[\n,]/).map(s => s.trim()).filter(Boolean),
      links: textAlsLinks(form.links),
    }, projekt?.id),
    onSuccess: ({ id }) => {
      queryClient.invalidateQueries({ queryKey: ['projekte'] });
      queryClient.invalidateQueries({ queryKey: ['projekt', id] });
      queryClient.invalidateQueries({ queryKey: ['composeAuswahl'] });
      onSaved?.(id);
      onClose();
    },
  });

  const chip = (an: boolean) => clsx('text-xs px-2.5 py-1.5 rounded-lg border transition-colors', an ? 'bg-accent/15 border-accent/30 text-white' : 'border-white/[0.07] text-white/60 hover:text-white/85');

  return (
    <Modal isOpen onClose={onClose} title={projekt ? 'Projekt bearbeiten' : 'Neues Projekt'}>
      <div className="p-5 space-y-4 overflow-y-auto">
        <div className="grid sm:grid-cols-2 gap-3">
          <Feld label="Name"><input className="glass-input w-full" value={form.name} onChange={e => setze({ name: e.target.value })} placeholder="z. B. LawNet" /></Feld>
          <Feld label="Beschreibung"><input className="glass-input w-full" value={form.description} onChange={e => setze({ description: e.target.value })} /></Feld>
        </div>
        <div>
          <p className="text-xs text-white/55 mb-1.5">Farbe</p>
          <div className="flex flex-wrap gap-2">
            {FARBEN.map(f => (
              <button key={f} type="button" onClick={() => setze({ color: f })} aria-label={`Farbe ${f}`} aria-pressed={form.color === f}
                className={clsx('w-7 h-7 rounded-full border-2', form.color === f ? 'border-white' : 'border-transparent')} style={{ background: f }} />
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs text-white/55 mb-1.5">Container-Gruppen (Dienste und Fehler kommen daraus)</p>
          <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
            {compose?.map(c => {
              const belegt = !!c.projectId && c.projectId !== projekt?.id;
              return (
                <button key={c.name} type="button" onClick={() => setze({ compose: umschalten(form.compose, c.name) })}
                  className={clsx(chip(form.compose.includes(c.name)), belegt && 'opacity-40')} title={belegt ? 'Gehört schon zu einem anderen Projekt' : undefined}>
                  {c.name} <span className="text-white/40">{c.services}</span>
                </button>
              );
            })}
            {compose && !compose.length && <p className="text-xs text-white/50">Noch keine Dienste erkannt.</p>}
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Feld label="GitHub-Repos (je Zeile besitzer/name)">
            <textarea className="glass-input w-full h-24 resize-none" value={form.repos} onChange={e => setze({ repos: e.target.value })} />
          </Feld>
          <Feld label="Links (je Zeile Name | https://…)">
            <textarea className="glass-input w-full h-24 resize-none" value={form.links} onChange={e => setze({ links: e.target.value })} />
          </Feld>
        </div>
        <div>
          <p className="text-xs text-white/55 mb-1.5">Einnahmen aus diesen Quellen zählen zu diesem Projekt</p>
          <div className="flex flex-wrap gap-1.5">
            {QUELLEN.map(q => (
              <button key={q.id} type="button" onClick={() => setze({ sources: umschalten(form.sources, q.id) })} aria-pressed={form.sources.includes(q.id)} className={chip(form.sources.includes(q.id))}>{q.label}</button>
            ))}
          </div>
        </div>
        {speichern.isError && <p className="text-xs text-red-400">{(speichern.error as Error).message}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn-glass text-sm">Abbrechen</button>
          <button onClick={() => speichern.mutate()} disabled={!form.name.trim() || speichern.isPending} className="btn-primary text-sm flex items-center gap-1.5 disabled:opacity-40">
            {speichern.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Speichern
          </button>
        </div>
      </div>
    </Modal>
  );
}
