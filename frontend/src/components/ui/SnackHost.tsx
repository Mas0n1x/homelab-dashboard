/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { clsx } from 'clsx';
import { useSnackStore } from '@/stores/snackStore';

/** Zeigt die aktuelle Snackbar; mobil über der unteren Navigation, am Rechner unten mittig. */
export function SnackHost() {
  const { snack, schliesse } = useSnackStore();
  return (
    <div className="fixed left-0 right-0 z-[70] flex justify-center px-4 pointer-events-none bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6">
      <AnimatePresence>
        {snack && (
          <motion.div
            key={snack.id}
            role="status"
            initial={{ opacity: 0, y: 16, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            className={clsx(
              'pointer-events-auto flex items-center gap-3 max-w-md w-full md:w-auto rounded-2xl border pl-4 pr-2 py-2 text-sm shadow-2xl backdrop-blur-xl',
              snack.art === 'fehler' ? 'bg-red-950/80 border-red-500/30 text-red-100' : 'bg-[#16162a]/90 border-white/[0.1] text-white/90',
            )}
          >
            <span className="flex-1 min-w-0">{snack.text}</span>
            {snack.aktion && (
              <button
                onClick={() => { snack.aktion!.onClick(); schliesse(); }}
                className="flex-shrink-0 min-h-[40px] px-3 rounded-xl text-accent-light font-semibold active:bg-white/[0.08] hover:bg-white/[0.06]"
              >
                {snack.aktion.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
