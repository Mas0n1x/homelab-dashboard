/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

/**
 * Ruhiger, fast schwarzer Hintergrund (V45): ein weicher Lichtfleck in der Akzentfarbe. Mobil kleiner und
 * schwächer weichgezeichnet: die Fläche eines Weichzeichners wächst quadratisch.
 */
export function Background() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-[var(--page-bg)]" aria-hidden="true">
      <div
        className="absolute top-[-20%] left-[-10%] w-[360px] h-[360px] blur-[70px] md:w-[760px] md:h-[760px] md:blur-[150px] rounded-full animate-glow-pulse"
        style={{ background: 'rgba(var(--accent-rgb), calc(0.08 * var(--orb-opacity)))' }}
      />
      <div
        className="absolute inset-0"
        style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgb(var(--fg-rgb) / 0) 100%)' }}
      />
    </div>
  );
}
