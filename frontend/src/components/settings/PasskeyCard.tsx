/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { startRegistration } from '@simplewebauthn/browser';
import { Copy, Loader2, ScanFace, Trash2 } from 'lucide-react';
import { GlassCard } from '@/components/ui/GlassCard';
import * as api from '@/lib/api';
import { SectionHeader } from './ui';

const datum = (t: string) => new Date(`${t.replace(' ', 'T')}Z`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** Passkey als zweiter Faktor samt Notfallcodes. */
export function PasskeyCard() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['passkeys'], queryFn: api.getPasskeys });
  const [passwort, setPasswort] = useState('');
  const [name, setName] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [laeuft, setLaeuft] = useState(false);

  const liste = data?.passkeys ?? [];

  const tue = async (aktion: () => Promise<void>) => {
    setFehler('');
    setLaeuft(true);
    try {
      await aktion();
      qc.invalidateQueries({ queryKey: ['passkeys'] });
    } catch (e) {
      const err = e as Error;
      setFehler(err.name === 'NotAllowedError' ? 'Abgebrochen' : err.name === 'InvalidStateError' ? 'Dieses Gerät ist schon eingetragen' : err.message);
    } finally {
      setLaeuft(false);
    }
  };

  const anlegen = () => tue(async () => {
    const { ticket, options } = await api.passkeyStart(passwort);
    const antwort = await startRegistration({ optionsJSON: options });
    const r = await api.passkeyFertig(ticket, antwort, name);
    if (r.codes) setCodes(r.codes);
    setName('');
  });

  return (
    <GlassCard>
      <div className="relative z-10">
        <SectionHeader
          icon={ScanFace}
          tint="bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
          title="Zweiter Faktor (Passkey)"
          desc={liste.length ? `Aktiv · ${data?.codes ?? 0} Notfallcodes übrig` : 'Aus. Mit Passkey reicht das Passwort allein nicht mehr.'}
        />

        {codes && (
          <div className="mb-4 max-w-xl rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3">
            <p className="text-sm text-amber-300">Notfallcodes: jetzt speichern, sie werden nur einmal angezeigt.</p>
            <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-sm">
              {codes.map(c => <span key={c} className="text-center select-all">{c}</span>)}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => navigator.clipboard.writeText(codes.join('\n'))} className="btn-glass text-xs flex items-center justify-center gap-1.5"><Copy className="w-3.5 h-3.5" /> Kopieren</button>
              <button onClick={() => setCodes(null)} className="btn-glass text-xs">Gespeichert</button>
            </div>
          </div>
        )}

        <div className="space-y-4 max-w-xl">
          {liste.map(p => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl border border-white/[0.05] bg-white/[0.015] px-3 py-2.5">
              <ScanFace className="w-4 h-4 text-white/55 flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm truncate">{p.name}</p>
                <p className="text-[12px] text-white/50 truncate">{p.adresse} · seit {datum(p.angelegt)}{p.genutzt ? ` · zuletzt ${datum(p.genutzt)}` : ''}</p>
              </div>
              <button
                onClick={() => { if (window.confirm(`Passkey „${p.name}“ entfernen?`)) tue(() => api.passkeyEntfernen(p.id, passwort).then(() => undefined)); }}
                disabled={!passwort || laeuft}
                className="p-1.5 rounded-lg text-white/50 hover:text-red-400 hover:bg-red-500/10 flex-shrink-0 disabled:opacity-30"
                title={passwort ? 'Entfernen' : 'Zum Entfernen erst das Passwort eingeben'}
                aria-label={`${p.name} entfernen`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-white/55 block mb-1.5">Dein Passwort</label>
              <input type="password" className="glass-input w-full" value={passwort} onChange={e => setPasswort(e.target.value)} placeholder="Zum Ändern nötig" autoComplete="current-password" />
            </div>
            <div>
              <label className="text-xs text-white/55 block mb-1.5">Name des Geräts</label>
              <input className="glass-input w-full" value={name} onChange={e => setName(e.target.value)} placeholder="z.B. iPhone" />
            </div>
          </div>
          {fehler && <p className="text-xs text-red-400">{fehler}</p>}
          <div className="flex flex-wrap gap-2">
            <button onClick={anlegen} disabled={!passwort || laeuft} className="btn-primary text-xs flex items-center gap-2 disabled:opacity-40">
              {laeuft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanFace className="w-3.5 h-3.5" />} Passkey hinzufügen
            </button>
            {liste.length > 0 && (
              <button onClick={() => tue(async () => setCodes((await api.passkeyCodes(passwort)).codes))} disabled={!passwort || laeuft} className="btn-glass text-xs disabled:opacity-40">
                Neue Notfallcodes
              </button>
            )}
          </div>
        </div>
      </div>
    </GlassCard>
  );
}
