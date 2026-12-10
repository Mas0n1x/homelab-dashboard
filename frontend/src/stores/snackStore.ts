/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { create } from 'zustand';

export interface Snack { id: number; text: string; aktion?: { label: string; onClick: () => void }; art: 'info' | 'fehler' }

interface SnackStore {
  snack: Snack | null;
  zeige: (text: string, opts?: { aktion?: Snack['aktion']; art?: Snack['art']; dauerMs?: number }) => void;
  schliesse: () => void;
}

let zaehler = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Kurze Rückmeldung am unteren Rand (über der mobilen Navigation), optional mit „Rückgängig". */
export const useSnackStore = create<SnackStore>((set) => ({
  snack: null,
  zeige: (text, opts = {}) => {
    clearTimeout(timer);
    const id = ++zaehler;
    set({ snack: { id, text, aktion: opts.aktion, art: opts.art ?? 'info' } });
    timer = setTimeout(() => set((s) => (s.snack?.id === id ? { snack: null } : s)), opts.dauerMs ?? 6000);
  },
  schliesse: () => { clearTimeout(timer); set({ snack: null }); },
}));
