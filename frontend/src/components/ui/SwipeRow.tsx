/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useMotionValue, useTransform } from 'framer-motion';

export interface SwipeAktion { label: string; icon: ReactNode; farbe: string; onTrigger: () => void }

const SCHWELLE = 88;

/**
 * Zeile mit Wischgesten für Touch-Geräte: nach links (`links`) bzw. rechts (`rechts`)
 * ziehen löst die Aktion aus, die Zeile federt zurück. Am Rechner (feiner Zeiger)
 * passiert nichts — dort gibt es die Schaltflächen. Senkrechtes Scrollen bleibt frei.
 */
export function SwipeRow({ children, links, rechts, className, onClick, aus }: {
  children: ReactNode; links?: SwipeAktion; rechts?: SwipeAktion; className?: string; onClick?: () => void;
  /** Gesten abschalten, z. B. wenn die Zeile in einer waagerecht scrollenden Spalte steht. */
  aus?: boolean;
}) {
  const x = useMotionValue(0);
  const [touchGeraet, setTouch] = useState(false);
  const touch = touchGeraet && !aus;
  const gezogen = useRef(false);
  const linksDeckkraft = useTransform(x, [-SCHWELLE, -24, 0], [1, 0.5, 0]);
  const rechtsDeckkraft = useTransform(x, [0, 24, SCHWELLE], [0, 0.5, 1]);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const setze = () => setTouch(mq.matches);
    setze();
    mq.addEventListener('change', setze);
    return () => mq.removeEventListener('change', setze);
  }, []);

  const aktionsFlaeche = (a: SwipeAktion, seite: 'links' | 'rechts') => (
    <motion.div
      aria-hidden
      style={{ opacity: seite === 'links' ? linksDeckkraft : rechtsDeckkraft, backgroundColor: a.farbe }}
      className={`absolute inset-y-0 ${seite === 'links' ? 'right-0 justify-end pr-5' : 'left-0 justify-start pl-5'} w-1/2 flex items-center gap-2 text-sm font-semibold text-white`}
    >
      {seite === 'links' ? <>{a.label}{a.icon}</> : <>{a.icon}{a.label}</>}
    </motion.div>
  );

  return (
    <div className={`relative overflow-hidden ${className ?? ''}`}>
      {touch && links && aktionsFlaeche(links, 'links')}
      {touch && rechts && aktionsFlaeche(rechts, 'rechts')}
      <motion.div
        style={{ x, ...(touch ? { touchAction: 'pan-y' } : {}) }}
        drag={touch && (links || rechts) ? 'x' : false}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: links ? 0.6 : 0, right: rechts ? 0.6 : 0 }}
        onDragStart={() => { gezogen.current = true; }}
        onDragEnd={(_, info) => {
          if (info.offset.x <= -SCHWELLE && links) links.onTrigger();
          else if (info.offset.x >= SCHWELLE && rechts) rechts.onTrigger();
          setTimeout(() => { gezogen.current = false; }, 50);
        }}
        onClickCapture={(e) => { if (gezogen.current) e.stopPropagation(); }}
        onClick={onClick}
        className="relative"
      >
        {children}
      </motion.div>
    </div>
  );
}
