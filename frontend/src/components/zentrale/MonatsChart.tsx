/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { clsx } from 'clsx';
import { euro } from '@/lib/zentrale';

const REIHEN = [
  { key: 'einnahmen', label: 'Einnahmen', farbe: '#3987e5' },
  { key: 'ausgaben', label: 'Ausgaben', farbe: '#d95926' },
] as const;
const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

type Monat = { monat: string; einnahmen: number; ausgaben: number };

/** Obergrenze der Achse: die nächste "runde" Zahl über dem Höchstwert. */
function runde(max: number) {
  if (max <= 0) return 100;
  const stufe = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 10].map(f => f * stufe).find(v => v >= max)!;
}
const kurz = (n: number) => `${n.toLocaleString('de-DE', { maximumFractionDigits: n < 10 ? 1 : 0 })} €`;

export function MonatsChart({ daten }: { daten: Monat[] }) {
  const [aktiv, setAktiv] = useState<number | null>(null);
  const [tabelle, setTabelle] = useState(false);
  const oben = runde(Math.max(...daten.flatMap(m => [m.einnahmen, m.ausgaben])));

  return (
    <div>
      <div className="flex items-center gap-4 mb-3">
        {REIHEN.map(r => (
          <span key={r.key} className="flex items-center gap-1.5 text-xs text-white/70">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: r.farbe }} /> {r.label}
          </span>
        ))}
        <button onClick={() => setTabelle(!tabelle)} className="ml-auto text-xs text-white/55 hover:text-white">{tabelle ? 'Als Diagramm' : 'Als Tabelle'}</button>
      </div>

      {tabelle ? (
        <table className="w-full text-xs tabular-nums">
          <thead><tr className="text-white/50 text-left"><th className="font-normal py-1">Monat</th>{REIHEN.map(r => <th key={r.key} className="font-normal text-right">{r.label}</th>)}<th className="font-normal text-right">Ergebnis</th></tr></thead>
          <tbody>
            {daten.map((m, i) => (
              <tr key={m.monat} className="border-t border-white/[0.05]">
                <td className="py-1">{MONATE[i]}</td>
                <td className="text-right">{euro(m.einnahmen)}</td>
                <td className="text-right">{euro(m.ausgaben)}</td>
                <td className="text-right">{euro(m.einnahmen - m.ausgaben)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="flex gap-2">
          <div className="flex flex-col justify-between h-48 text-[11px] text-white/40 text-right tabular-nums w-14 flex-shrink-0">
            {[oben, oben / 2, 0].map(v => <span key={v} className="leading-none">{kurz(v)}</span>)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="relative h-48">
              {[0, 50, 100].map(p => <div key={p} className="absolute inset-x-0 h-px bg-white/[0.07]" style={{ top: `${p}%` }} />)}
              <div className="absolute inset-0 grid grid-cols-12">
                {daten.map((m, i) => (
                  <button
                    key={m.monat}
                    type="button"
                    onMouseEnter={() => setAktiv(i)} onMouseLeave={() => setAktiv(null)}
                    onFocus={() => setAktiv(i)} onBlur={() => setAktiv(null)}
                    aria-label={`${MONATE[i]}: Einnahmen ${euro(m.einnahmen)}, Ausgaben ${euro(m.ausgaben)}`}
                    className={clsx('flex items-end justify-center gap-[2px] h-full px-0.5 rounded-md', aktiv === i && 'bg-white/[0.04]')}
                  >
                    {REIHEN.map(r => (
                      <span key={r.key} className="w-full max-w-[14px] rounded-t-[4px]" style={{ background: r.farbe, height: `${(m[r.key] / oben) * 100}%`, minHeight: m[r.key] > 0 ? 2 : 0 }} />
                    ))}
                  </button>
                ))}
              </div>
              {aktiv !== null && (
                <div role="tooltip" className="pointer-events-none absolute top-0 z-10 rounded-lg border border-white/10 bg-[#12141f] px-3 py-2 text-xs whitespace-nowrap shadow-xl"
                  style={aktiv < 6 ? { left: `${((aktiv + 1) / 12) * 100}%` } : { right: `${((12 - aktiv) / 12) * 100}%` }}>
                  <p className="font-medium mb-1">{MONATE[aktiv]}</p>
                  {REIHEN.map(r => (
                    <p key={r.key} className="flex items-center gap-1.5 text-white/75">
                      <span className="w-2 h-2 rounded-sm" style={{ background: r.farbe }} /> {r.label}
                      <span className="ml-auto pl-3 tabular-nums">{euro(daten[aktiv][r.key])}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div className="grid grid-cols-12 mt-1.5 text-[11px] text-white/40 text-center">
              {MONATE.map(m => <span key={m}><span className="sm:hidden">{m[0]}</span><span className="hidden sm:inline">{m}</span></span>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
