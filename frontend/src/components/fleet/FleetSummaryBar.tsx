/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { Cpu, MemoryStick, Box, Wifi } from 'lucide-react';
import { useFleetStore } from '@/stores/fleetStore';
import { useServerStore } from '@/stores/serverStore';

import { istErreichbar, zahl } from '@/lib/formatters';
import { Zaehler } from '@/components/ui/Zaehler';
import { Skeleton } from '@/components/ui/Skeleton';
import { DEFAULT_LIMITS, LEVEL_TEXT, level } from '@/lib/health';
export function FleetSummaryBar() {
  const { servers } = useServerStore();
  const { serverData } = useFleetStore();

  let totalContainers = 0;
  let runningContainers = 0;
  let avgCpu = 0;
  let totalMem = 0;
  let usedMem = 0;
  let onlineCount = 0;
  let cpuCount = 0;

  servers.forEach(server => {
    const data = serverData[server.id];
    if (!data) return;

    const { system, containers } = data;
    if (containers) {
      totalContainers += containers.length;
      runningContainers += containers.filter(c => c.state === 'running').length;
    }
    if (system) {
      avgCpu += system.cpu.total;
      cpuCount++;
      totalMem += system.memory.total;
      usedMem += system.memory.used;
    }
    if (istErreichbar(server.status)) onlineCount++;
  });

  if (cpuCount > 0) avgCpu = avgCpu / cpuCount;

  const stats = [
    {
      icon: <Wifi className="w-4 h-4" />,
      label: 'Server online',
      value: <><Zaehler wert={onlineCount} />/{servers.length}</>,
      color: onlineCount === servers.length ? 'text-emerald-400' : 'text-amber-400',
    },
    {
      icon: <Cpu className="w-4 h-4" />,
      label: 'Ø CPU',
      value: <Zaehler wert={avgCpu} nachkomma={1} suffix=" %" />,
      // gleiche Stufen wie Karten und Alarme (Schwelle − 15 Punkte = Warnung)
      color: LEVEL_TEXT[level(avgCpu, DEFAULT_LIMITS.cpu)],
    },
    {
      icon: <MemoryStick className="w-4 h-4" />,
      label: 'RAM',
      // Einheit nur einmal — „9.4 GB / 19.8 GB" wurde in der Mobil-Kachel abgeschnitten.
      value: totalMem > 0
        ? <><Zaehler wert={usedMem / 1024 ** 3} nachkomma={1} /> / {zahl(totalMem / 1024 ** 3, 1)} GB</>
        : 'n. v.',
      color: 'text-purple-400',
    },
    {
      icon: <Box className="w-4 h-4" />,
      label: 'Container',
      value: <><Zaehler wert={runningContainers} />/{totalContainers}</>,
      color: 'text-cyan-400',
    },
  ];

  if (servers.length === 0) return <Skeleton className="h-10 w-full rounded-xl" />;

  // Eine schmale Zeile: die Details stehen je Server in der Tabelle darunter.
  return (
    <div className="glass-card-elevated grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-2 px-4 py-2.5">
      {stats.map(stat => (
        <div key={stat.label} className="flex items-center justify-center gap-2 min-w-0 text-[12px]">
          <span className="text-white/45 flex-shrink-0">{stat.icon}</span>
          <span className="text-white/50 truncate">{stat.label}</span>
          <span className={`font-semibold tabular-nums whitespace-nowrap ${stat.color}`}>{stat.value}</span>
        </div>
      ))}
    </div>
  );
}
