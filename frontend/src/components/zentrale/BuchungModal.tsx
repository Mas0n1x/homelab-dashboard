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

const KATEGORIEN = ['Server', 'Domain', 'Abo', 'Software', 'Material', 'Versand', 'Gebühren', 'Verkauf', 'Rechnung', 'Sonstiges'];

export function BuchungModal({ buchung, onClose }: { buchung: z.Buchung | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { data: projekte } = useQuery({ queryKey: ['projektNamen'], queryFn: z.getProjektNamen });
  const [form, setForm] = useState({
    type: buchung?.type ?? ('ausgabe' as z.Buchung['type']),
    title: buchung?.title ?? '',
    amount: buchung ? String(buchung.amount).replace('.', ',') : '',
    category: buchung?.category ?? 'Abo',
    projectId: buchung?.projectId ?? '',
    interval: buchung?.interval ?? ('monatlich' as z.Rhythmus),
    date: buchung?.date ?? new Date().toLocaleDateString('sv-SE'),
    endDate: buchung?.endDate ?? '',
    notes: buchung?.notes ?? '',
  });
  const setze = (teil: Partial<typeof form>) => setForm(f => ({ ...f, ...teil }));

  const speichern = useMutation({
    mutationFn: () => z.saveBuchung({
      ...form,
      amount: Number(form.amount.replace(/\./g, '').replace(',', '.')),
      projectId: form.projectId || null,
      endDate: form.endDate || null,
    }, buchung?.id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['geld'] }); onClose(); },
  });

  return (
    <Modal isOpen onClose={onClose} title={buchung ? 'Buchung bearbeiten' : 'Neue Buchung'} size="sm">
      <div className="p-5 space-y-3 overflow-y-auto">
        <div className="grid grid-cols-2 gap-2">
          {(['ausgabe', 'einnahme'] as const).map(t => (
            <button key={t} type="button" onClick={() => setze({ type: t })} aria-pressed={form.type === t}
              className={clsx('py-2 rounded-xl border text-sm', form.type === t ? 'bg-accent/15 border-accent/30 text-white' : 'border-white/[0.07] text-white/60')}>
              {t === 'ausgabe' ? 'Ausgabe' : 'Einnahme'}
            </button>
          ))}
        </div>
        <Feld label="Bezeichnung"><input className="glass-input w-full" value={form.title} onChange={e => setze({ title: e.target.value })} placeholder="z. B. Domain mas0n1x.online" /></Feld>
        <div className="grid grid-cols-2 gap-3">
          <Feld label="Betrag in €"><input className="glass-input w-full" inputMode="decimal" value={form.amount} onChange={e => setze({ amount: e.target.value })} placeholder="9,99" /></Feld>
          <Feld label="Rhythmus">
            <select className="glass-input w-full" value={form.interval} onChange={e => setze({ interval: e.target.value as z.Rhythmus })}>
              <option value="einmalig">Einmalig</option>
              <option value="monatlich">Monatlich</option>
              <option value="jaehrlich">Jährlich</option>
            </select>
          </Feld>
          <Feld label={form.interval === 'einmalig' ? 'Bezahlt am' : 'Erste Zahlung'}><input type="date" className="glass-input w-full" value={form.date} onChange={e => setze({ date: e.target.value })} /></Feld>
          <Feld label="Letzte Zahlung (optional)"><input type="date" className="glass-input w-full disabled:opacity-40" disabled={form.interval === 'einmalig'} value={form.endDate} onChange={e => setze({ endDate: e.target.value })} /></Feld>
          <Feld label="Kategorie">
            <select className="glass-input w-full" value={form.category} onChange={e => setze({ category: e.target.value })}>
              {Array.from(new Set([...KATEGORIEN, form.category])).map(k => <option key={k}>{k}</option>)}
            </select>
          </Feld>
          <Feld label="Projekt">
            <select className="glass-input w-full" value={form.projectId} onChange={e => setze({ projectId: e.target.value })}>
              <option value="">Keins</option>
              {projekte?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Feld>
        </div>
        <Feld label="Notiz"><input className="glass-input w-full" value={form.notes} onChange={e => setze({ notes: e.target.value })} /></Feld>
        {speichern.isError && <p className="text-xs text-red-400">{(speichern.error as Error).message}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="btn-glass text-sm">Abbrechen</button>
          <button onClick={() => speichern.mutate()} disabled={!form.title.trim() || !form.amount || speichern.isPending} className="btn-primary text-sm flex items-center gap-1.5 disabled:opacity-40">
            {speichern.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Speichern
          </button>
        </div>
      </div>
    </Modal>
  );
}
