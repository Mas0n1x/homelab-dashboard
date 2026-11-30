/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { animate } from 'framer-motion';
import { zahl } from '@/lib/formatters';
import { useLowMotion } from '@/hooks/useLowMotion';

/**
 * Zahl, die beim ersten Erscheinen von 0 hochzählt und bei Änderungen weich
 * zum neuen Wert gleitet. Mobil und bei „reduzierte Bewegung" springt sie direkt.
 */
export function Zaehler({ wert, nachkomma = 0, suffix = '' }: { wert: number; nachkomma?: number; suffix?: string }) {
  const low = useLowMotion();
  const aktuell = useRef(0);
  const [anzeige, setAnzeige] = useState(low ? wert : 0);

  useEffect(() => {
    if (low) { aktuell.current = wert; setAnzeige(wert); return; }
    const c = animate(aktuell.current, wert, {
      duration: 0.8,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: v => { aktuell.current = v; setAnzeige(v); },
    });
    return () => c.stop();
  }, [wert, low]);

  return <>{zahl(anzeige, nachkomma)}{suffix}</>;
}
