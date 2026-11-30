/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useQuery } from '@tanstack/react-query';
import * as api from '@/lib/api';
import type { DiskForecast, ImageUpdateSummary, MemoryTrend, EtsyOrders } from '@/lib/types';

type Ton = 'ok' | 'warn' | 'crit' | 'neutral';
export interface Summary { text: string | null; ton: Ton }

/** Kurzfassung „Betrieb" — teilt die Abfragen (und den Cache) mit den vier Widgets. */
export function useBetriebSummary(): Summary {
  const { data: img } = useQuery<ImageUpdateSummary>({ queryKey: ['image-update-summary'], queryFn: api.getImageUpdateSummary, staleTime: 120000, refetchInterval: 300000, retry: false });
  const { data: disk } = useQuery<DiskForecast>({ queryKey: ['disk-forecast'], queryFn: () => api.getDiskForecast(30), staleTime: 300000, refetchInterval: 600000, retry: false });
  const { data: ram } = useQuery<MemoryTrend[]>({ queryKey: ['memory-trends'], queryFn: api.getMemoryTrends, staleTime: 300000, retry: false });

  const teile: string[] = [];
  let ton: Ton = 'ok';
  const veraltet = img?.counts?.outdated ?? 0;
  if (veraltet > 0) { teile.push(`${veraltet} ${veraltet === 1 ? 'Image' : 'Images'} veraltet`); ton = 'warn'; }
  const tage = (disk?.servers ?? []).map(s => s.daysUntilFull).filter((t): t is number => t != null);
  const naechste = tage.length ? Math.min(...tage) : null;
  if (naechste != null && naechste <= 90) { teile.push(`Platte voll in ~${Math.round(naechste)} Tagen`); ton = naechste <= 30 ? 'crit' : ton === 'ok' ? 'warn' : ton; }
  const lecks = (ram ?? []).filter(t => t.status === 'steigend').length;
  if (lecks > 0) { teile.push(`${lecks} ${lecks === 1 ? 'RAM-Trend steigt' : 'RAM-Trends steigen'}`); if (ton === 'ok') ton = 'warn'; }

  if (!img && !disk && !ram) return { text: null, ton: 'neutral' };
  return { text: teile.length ? teile.join(' · ') : 'alles ruhig', ton };
}

/** Kurzfassung „Business": neue Anfragen und offene Etsy-Bestellungen. */
export function useBusinessSummary(): Summary {
  const { data } = useQuery({ queryKey: ['business-requests'], queryFn: () => api.getBusinessRequests(), refetchInterval: 30000 });
  const { data: shop } = useQuery<EtsyOrders>({ queryKey: ['etsy-orders'], queryFn: () => api.getEtsyOrders(), enabled: false }); // nur mitlesen: die Shop-Kachel holt die Daten
  const neu = (data?.items ?? []).filter(i => i.isNew).length;
  const offen = shop?.openCount ?? 0;
  const teile: string[] = [];
  if (neu > 0) teile.push(`${neu} neue ${neu === 1 ? 'Anfrage' : 'Anfragen'}`);
  if (offen > 0) teile.push(`${offen} offene ${offen === 1 ? 'Bestellung' : 'Bestellungen'}`);
  if (!data) return { text: null, ton: 'neutral' };
  return { text: teile.length ? teile.join(' · ') : 'nichts Neues', ton: teile.length ? 'warn' : 'ok' };
}
