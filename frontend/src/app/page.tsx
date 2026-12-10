/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { ServerTable } from '@/components/fleet/ServerTable';
import { FleetSummaryBar } from '@/components/fleet/FleetSummaryBar';
import { FleetBentoGrid } from '@/components/fleet/FleetBentoGrid';
import { AttentionCenter } from '@/components/dashboard/AttentionCenter';
import { RequestsWidget } from '@/components/dashboard/RequestsWidget';
import { TodayWidget } from '@/components/dashboard/TodayWidget';
import { ChangesWidget } from '@/components/dashboard/ChangesWidget';
import { ImageUpdatesWidget } from '@/components/dashboard/ImageUpdatesWidget';
import { DiskForecastWidget } from '@/components/dashboard/DiskForecastWidget';
import { ShopWidget } from '@/components/dashboard/ShopWidget';
import { MemoryTrendWidget } from '@/components/dashboard/MemoryTrendWidget';
import { PiholeWidget } from '@/components/dashboard/PiholeWidget';
import { FleetActions } from '@/components/fleet/FleetActions';
import { useFleetWebSocket } from '@/hooks/useFleetWebSocket';
import { useServerStore } from '@/stores/serverStore';
import { PageTransition } from '@/components/ui/PageTransition';
import { CollapsibleSection } from '@/components/ui/CollapsibleSection';
import { useBetriebSummary, useBusinessSummary } from '@/hooks/useAbschnittSummary';

const UEBERSCHRIFT = 'section-title';

export default function FleetOverviewPage() {
  useFleetWebSocket();
  const router = useRouter();
  const { servers } = useServerStore();
  const betrieb = useBetriebSummary();
  const business = useBusinessSummary();

  return (
    <PageTransition>
      <div className="space-y-6">
        {/* Kopf: das Wetter wohnt in der Kopfleiste — hier gehört die Bühne der Flotte. */}
        <h1 className="text-2xl font-bold tracking-tight">
          Fleet <span className="text-gradient">Übersicht</span>
        </h1>

        {/* Status-Band: „läuft alles?" und die Flotten-Kennzahlen als zusammengehörige Einheit. */}
        <div className="space-y-2">
          <AttentionCenter />
          <FleetSummaryBar />
        </div>

        {/* Ab xl: Flotte links, schmale Seitenspalte (Business) rechts. Darunter bleibt es eine Spalte —
            die Wrapper sind dort `contents`, damit `order` die Reihenfolge wie gewohnt bestimmt. */}
        <div className="flex flex-col gap-6 xl:grid xl:grid-cols-[minmax(0,1fr)_21rem] xl:items-start">
          <div className="contents xl:block xl:space-y-6 min-w-0">
            <div className="order-1">
              {/* Mobil: Überschrift in eigener Zeile, Aktionen darunter — nebeneinander franst es auf 390 px aus. */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                <h2 className={`${UEBERSCHRIFT} flex-shrink-0`}>Server</h2>
                <div className="flex items-center gap-1 flex-wrap justify-start sm:justify-end">
                  <FleetActions />
                  <button
                    onClick={() => router.push('/settings')}
                    className="flex items-center gap-1 text-[12px] text-white/55 hover:text-white/85 transition-colors px-2.5 py-1.5 rounded-lg hover:bg-white/[0.04]"
                  >
                    <Plus className="w-3 h-3" /> Server hinzufügen
                  </button>
                </div>
              </div>
              <ServerTable />
            </div>

            {/* Betrieb — Änderungen, veraltete Images, Platten-Prognose, RAM-Trend.
                Alle melden sich sonst nicht von selbst: ein abgeräumter Dienst,
                ein seit Monaten nicht aktualisiertes Image, eine volllaufende
                Platte und ein schleichendes Speicherleck fallen erst auf, wenn es weh tut.
                Zugeklappt verrät die Zusammenfassung im Kopf, ob etwas ansteht. */}
            <div className="order-2">
              <CollapsibleSection id="betrieb" startZu title="Betrieb" summary={betrieb.text} ton={betrieb.ton}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 [&>*]:h-full">
                  <ChangesWidget />
                  <ImageUpdatesWidget />
                  <DiskForecastWidget />
                  <MemoryTrendWidget />
                  {/* Eigene Zeile über die volle Breite; bleibt bei fehlendem Passwort unsichtbar. */}
                  <div className="md:col-span-2 empty:hidden"><PiholeWidget /></div>
                </div>
              </CollapsibleSection>
            </div>

            <div className="order-4">
              <CollapsibleSection id="widgets" startZu title="Widgets">
                <FleetBentoGrid />
              </CollapsibleSection>
            </div>
          </div>

          {/* Seitenspalte: Heute + Business (Neue Anfragen aus SaleNet/Portfolio, Etsy-Shop) */}
          <aside className="contents xl:block xl:space-y-6 xl:sticky xl:top-4 min-w-0">
            {/* Tagesblock: was HEUTE ansteht — mobil ganz oben, am Desktop oben in der Seitenspalte. */}
            <div className="order-first min-w-0"><TodayWidget /></div>
            <div className="order-3 min-w-0">
              <CollapsibleSection id="business" title="Business" summary={business.text} ton={business.ton}>
                <div className="grid grid-cols-1 gap-3 [&>*]:h-full">
                  <RequestsWidget />
                  <ShopWidget />
                </div>
              </CollapsibleSection>
            </div>
          </aside>
        </div>
      </div>
    </PageTransition>
  );
}
