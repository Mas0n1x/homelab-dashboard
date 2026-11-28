/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { LucideIcon } from 'lucide-react';
import { clsx } from 'clsx';
import { GlassCard } from '@/components/ui/GlassCard';

export function Feld({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={clsx('block', className)}>
      <span className="block text-xs text-white/55 mb-1">{label}</span>
      {children}
    </label>
  );
}

/** Kennzahl-Kachel: Beschriftung, Wert, eine Zeile Einordnung. */
export function Kennzahl({ label, wert, hinweis, icon: Icon, tint }: { label: string; wert: string; hinweis: string; icon: LucideIcon; tint: string }) {
  return (
    <GlassCard className="h-full">
      <div className="flex items-center gap-2 mb-2">
        <div className={clsx('w-8 h-8 rounded-lg border flex items-center justify-center flex-shrink-0', tint)}><Icon className="w-4 h-4" /></div>
        <p className="text-xs text-white/55 truncate">{label}</p>
      </div>
      <p className="text-xl sm:text-2xl font-semibold truncate">{wert}</p>
      <p className="text-[12px] text-white/50 mt-0.5 line-clamp-2 sm:line-clamp-1">{hinweis}</p>
    </GlassCard>
  );
}

export function Karte({ titel, icon: Icon, aktion, children }: { titel: string; icon: LucideIcon; aktion?: React.ReactNode; children: React.ReactNode }) {
  return (
    <GlassCard className="h-full">
      <div className="flex items-center justify-between gap-2 mb-3 min-h-[30px]">
        <h2 className="text-sm font-semibold flex items-center gap-2"><Icon className="w-4 h-4 text-white/60" /> {titel}</h2>
        {aktion}
      </div>
      {children}
    </GlassCard>
  );
}

export const Leer = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-white/50 py-3">{children}</p>;
