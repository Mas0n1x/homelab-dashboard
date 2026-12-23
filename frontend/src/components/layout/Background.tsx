/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

/**
 * Ruhiger, fast schwarzer Hintergrund (V45): zwei weiche Lichtflecken — einer in
 * der Akzentfarbe, einer in Magenta — und eine Vignette. Mobil kleiner und
 * schwächer weichgezeichnet: die Fläche eines Weichzeichners wächst quadratisch.
 */
export function Background() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-[#07070b]" aria-hidden="true">
      <div
        className="absolute top-[-20%] left-[-10%] w-[360px] h-[360px] blur-[70px] md:w-[760px] md:h-[760px] md:blur-[150px] rounded-full animate-glow-pulse"
        style={{ background: 'rgba(var(--accent-rgb), calc(0.10 * var(--orb-opacity)))' }}
      />
      <div
        className="absolute bottom-[-20%] right-[-8%] w-[300px] h-[300px] blur-[60px] md:w-[620px] md:h-[620px] md:blur-[130px] rounded-full animate-glow-pulse"
        style={{ background: 'rgba(190, 40, 160, calc(0.09 * var(--orb-opacity)))', animationDelay: '2s' }}
      />
      <div
        className="absolute inset-0"
        style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(7,7,11,0.55) 100%)' }}
      />
    </div>
  );
}
