/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { FolderKanban, Loader2, Plus } from 'lucide-react';
import { PageTransition } from '@/components/ui/PageTransition';
import { PageHeader } from '@/components/ui/PageHeader';
import { GlassCard } from '@/components/ui/GlassCard';
import { ProjektModal } from '@/components/zentrale/ProjektModal';
import { zahl } from '@/lib/formatters';
import * as z from '@/lib/zentrale';

export default function ProjektePage() {
  const { data, isLoading, error } = useQuery({ queryKey: ['projekte'], queryFn: z.getProjekte, refetchInterval: 60000 });
  const [neu, setNeu] = useState(false);

  return (
    <PageTransition>
      <PageHeader
        title="Projekte"
        subtitle="Dienste, Code, Aufgaben und Geld je Projekt"
        icon={<FolderKanban className="w-5 h-5" />}
        actions={<button onClick={() => setNeu(true)} className="btn-primary text-xs flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Projekt</button>}
      />

      {isLoading && <p className="flex items-center gap-2 text-sm text-white/55 py-8 justify-center"><Loader2 className="w-4 h-4 animate-spin" /> Lade Projekte …</p>}
      {error && <p className="text-sm text-red-400">{(error as Error).message}</p>}
      {data && !data.length && (
        <GlassCard>
          <p className="text-sm text-white/65 py-6 text-center">Noch keine Projekte. Lege dein erstes an und wähle aus, welche Container und Repos dazugehören.</p>
        </GlassCard>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data?.map(p => (
          <Link key={p.id} href={`/projekte/${p.id}`} className="block h-full">
            <GlassCard className="h-full glass-card-hover">
              <div className="flex items-center gap-2.5 mb-1">
                <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: p.color }} />
                <h2 className="text-base font-semibold truncate">{p.name}</h2>
                {p.services.offline > 0 && <span className="ml-auto text-[11px] px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400">{p.services.offline} offline</span>}
              </div>
              <p className="text-xs text-white/50 truncate mb-3">{p.description || ' '}</p>
              <dl className="grid grid-cols-2 gap-2">
                {[
                  { k: 'Dienste online', v: p.services.total ? `${p.services.online}/${p.services.total}` : '–' },
                  { k: 'Offene Aufgaben', v: String(p.openTasks) },
                  { k: 'Stunden im Monat', v: zahl(p.hoursMonth) },
                  { k: 'Ergebnis im Jahr', v: z.euro(p.einnahmen - p.ausgaben), rot: p.einnahmen - p.ausgaben < 0 },
                ].map(f => (
                  <div key={f.k} className="rounded-xl bg-white/[0.02] border border-white/[0.05] px-3 py-2">
                    <dt className="text-[11px] text-white/50">{f.k}</dt>
                    <dd className={clsx('text-sm font-semibold tabular-nums', f.rot && 'text-red-400')}>{f.v}</dd>
                  </div>
                ))}
              </dl>
            </GlassCard>
          </Link>
        ))}
      </div>

      {neu && <ProjektModal projekt={null} onClose={() => setNeu(false)} />}
    </PageTransition>
  );
}
