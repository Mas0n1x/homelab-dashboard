/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { clsx } from 'clsx';

type Ton = 'ok' | 'warn' | 'crit' | 'neutral';
const TON: Record<Ton, string> = {
  ok: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
  warn: 'text-amber-300 bg-amber-500/10 border-amber-500/25',
  crit: 'text-red-300 bg-red-500/10 border-red-500/25',
  neutral: 'text-white/60 bg-white/[0.04] border-white/[0.08]',
};

/**
 * Abschnitt der Startseite, der sich zuklappen lässt (Zustand bleibt im Browser
 * gespeichert). Die Zusammenfassung steht im Kopf — auch zugeklappt sieht man
 * also, ob etwas Aufmerksamkeit braucht.
 */
export function CollapsibleSection({ id, title, summary, ton = 'neutral', startZu = false, children }: {
  id: string; title: string; summary?: string | null; ton?: Ton; startZu?: boolean; children: React.ReactNode;
}) {
  const key = `abschnitt:${id}`;
  const [offen, setOffen] = useState(!startZu);
  useEffect(() => {
    const v = localStorage.getItem(key);
    if (v) setOffen(v === 'auf');
  }, [key]);
  const umschalten = () => setOffen(o => { localStorage.setItem(key, o ? 'zu' : 'auf'); return !o; });

  return (
    <section aria-label={title}>
      <button
        onClick={umschalten}
        aria-expanded={offen}
        className="group w-full flex items-center gap-3 mb-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <h2 className="section-title flex-1 min-w-0 group-hover:text-white/80 transition-colors">{title}</h2>
        {summary && <span className={clsx('text-[11px] px-2 py-0.5 rounded-full border truncate max-w-[60%]', TON[ton])}>{summary}</span>}
        <ChevronDown className={clsx('w-4 h-4 text-white/45 group-hover:text-white/75 flex-shrink-0 transition-transform', !offen && '-rotate-90')} />
      </button>
      <AnimatePresence initial={false}>
        {offen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
            exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            style={{ overflow: 'hidden' }}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
