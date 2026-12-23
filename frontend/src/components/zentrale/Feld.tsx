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
/** Kennzahl-Kachel: neutrales Glas, Symbol im Akzent. (`tint` bleibt für bestehende Aufrufer erhalten.) */
export function Kennzahl({ label, wert, hinweis, icon: Icon }: { label: string; wert: string; hinweis: string; icon: LucideIcon; tint?: string }) {
  return (
    <div className="tile h-full">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="tile-label truncate">{label}</p>
        <span className="w-7 h-7 rounded-lg bg-accent/[0.13] flex items-center justify-center flex-shrink-0"><Icon className="w-3.5 h-3.5 text-accent-light" /></span>
      </div>
      <p className="text-2xl sm:text-3xl font-bold tabular-nums truncate">{wert}</p>
      <p className="tile-sub mt-1 line-clamp-2 sm:line-clamp-1">{hinweis}</p>
    </div>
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
