/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { clsx } from 'clsx';

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      className={clsx(
        'rounded-lg',
        'bg-gradient-to-r from-white/[0.02] via-white/[0.06] to-white/[0.02]',
        'bg-[length:300%_100%] animate-shimmer',
        className
      )}
    />
  );
}

export function CardSkeleton() {
  return (
    <div className="glass-card p-5 space-y-3">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-2 w-full" />
    </div>
  );
}

/** Platzhalter einer Server-Karte (gleiche Höhe wie die Kompaktkarte). */
export function ServerKartenSkeleton() {
  return (
    <div className="glass-card p-4 space-y-3.5 min-h-[196px]" aria-hidden="true">
      <div className="flex items-center gap-3">
        <Skeleton className="w-10 h-10 rounded-xl" />
        <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-1/2" /><Skeleton className="h-2.5 w-1/3" /></div>
      </div>
      <div className="space-y-2.5">
        <Skeleton className="h-7" /><Skeleton className="h-7" /><Skeleton className="h-7" />
      </div>
    </div>
  );
}
