/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { zahl } from '@/lib/formatters';
import { motion } from 'framer-motion';
import { Cpu, MemoryStick, HardDrive, Thermometer } from 'lucide-react';
import { clsx } from 'clsx';
import type { SystemStats } from '@/lib/types';

interface SystemGaugesProps {
  stats: SystemStats | null;
}

function ArcGauge({
  percent,
  label,
  icon,
  kachel,
  sublabel,
  size = 120,
}: {
  percent: number;
  label: string;
  icon: React.ReactNode;
  /** Kachel-Klasse (tile-green …) — Warn-/Kritisch-Zustand färbt die Kachel orange bzw. rot. */
  kachel: string;
  sublabel?: string;
  size?: number;
}) {
  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius * 0.75; // 270 degree arc
  const offset = circumference - (Math.min(percent, 100) / 100) * circumference;

  return (
    <div className={clsx('tile flex flex-col items-center', kachel)}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="rotate-[135deg]">
          {/* Background arc */}
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="currentColor" strokeOpacity={0.12}
            strokeWidth={strokeWidth}
            strokeDasharray={`${circumference} ${2 * Math.PI * radius}`}
            strokeDashoffset={0}
            strokeLinecap="round"
          />
          {/* Value arc */}
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--ring)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${circumference} ${2 * Math.PI * radius}`}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="opacity-60 mb-1">{icon}</span>
          <span className="text-2xl font-bold tabular-nums">
            {zahl(percent, 1)}%
          </span>
        </div>
      </div>
      <p className="tile-label mt-2">{label}</p>
      {sublabel && <p className="tile-sub mt-0.5">{sublabel}</p>}
    </div>
  );
}

function formatBytes(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${zahl(gb, 1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${zahl(mb, 0)} MB`;
}

export function SystemGauges({ stats }: SystemGaugesProps) {
  if (!stats) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="glass-card-elevated p-4 h-48 animate-pulse flex items-center justify-center">
            <div className="w-24 h-24 rounded-full bg-white/[0.02]" />
          </div>
        ))}
      </div>
    );
  }

  const stufe = (v: number, warn: number, krit: number, ok: string) => (v > krit ? 'tile-red' : v > warn ? 'tile-orange' : ok);
  const cpuK = stufe(stats.cpu.total, 50, 80, '');
  const memK = stufe(stats.memory.percent, 50, 80, '');
  const mainDisk = stats.disk?.[0];
  const diskK = stufe(mainDisk?.percent ?? 0, 75, 90, '');
  const temp = stats.temperature?.[0]?.value ?? null;
  const tempK = stufe(temp ?? 0, 60, 75, '');

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <ArcGauge
        percent={stats.cpu.total}
        label="CPU"
        icon={<Cpu className="w-4 h-4" />}
        kachel={cpuK}
        sublabel={`User: ${zahl(stats.cpu.user, 1)}% | Sys: ${zahl(stats.cpu.system, 1)}%`}
      />
      <ArcGauge
        percent={stats.memory.percent}
        label="Arbeitsspeicher"
        icon={<MemoryStick className="w-4 h-4" />}
        kachel={memK}
        sublabel={`${formatBytes(stats.memory.used)} / ${formatBytes(stats.memory.total)}`}
      />
      {mainDisk && (
        <ArcGauge
          percent={mainDisk.percent}
          label="Speicher"
          icon={<HardDrive className="w-4 h-4" />}
          kachel={diskK}
          sublabel={`${formatBytes(mainDisk.used)} / ${formatBytes(mainDisk.total)}`}
        />
      )}
      <ArcGauge
        percent={temp !== null ? Math.min((temp / 100) * 100, 100) : 0}
        label="Temperatur"
        icon={<Thermometer className="w-4 h-4" />}
        kachel={tempK}
        sublabel={temp !== null ? `${zahl(temp, 1)}°C` : 'n. v.'}
      />
    </div>
  );
}
