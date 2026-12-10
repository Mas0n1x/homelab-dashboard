/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, RefreshCw, Check, Loader2, AlertCircle } from 'lucide-react';
import { clsx } from 'clsx';
import { motion } from 'framer-motion';
import { GlassCard } from '@/components/ui/GlassCard';
import { useServerStore } from '@/stores/serverStore';
import * as api from '@/lib/api';
import type { ImageUpdate } from '@/lib/types';

export function ImageUpdates() {
  const queryClient = useQueryClient();
  const { activeServerId } = useServerStore();
  const [checking, setChecking] = useState(false);

  const { data: updates } = useQuery<ImageUpdate[]>({
    queryKey: ['image-updates', activeServerId],
    queryFn: async () => {
      setChecking(true);
      try {
        return await api.checkImageUpdates(activeServerId) as ImageUpdate[];
      } finally {
        setChecking(false);
      }
    },
    staleTime: 300000, // 5 min
    enabled: false,
  });

  // Ergebnis je Container: läuft, fertig oder Fehler (samt Hinweis zur Wiederherstellung).
  const [stand, setStand] = useState<Record<string, { art: 'laeuft' | 'ok' | 'fehler'; text?: string }>>({});
  const pullMutation = useMutation({
    mutationFn: (containerId: string) => api.pullAndRecreate(containerId, activeServerId),
    onMutate: (id) => setStand(s => ({ ...s, [id]: { art: 'laeuft' } })),
    onSuccess: (r, id) => {
      setStand(s => ({ ...s, [id]: { art: 'ok', text: r.gesundheit === 'gesund' ? 'Aktualisiert, Health-Check bestanden' : 'Aktualisiert, läuft stabil' } }));
      queryClient.invalidateQueries({ queryKey: ['image-updates', activeServerId] });
    },
    onError: (e: Error, id) => setStand(s => ({ ...s, [id]: { art: 'fehler', text: e.message } })),
  });
  const laeuft = Object.values(stand).some(s => s.art === 'laeuft');

  const handleCheck = async () => {
    setChecking(true);
    try {
      const result = await api.checkImageUpdates(activeServerId);
      queryClient.setQueryData(['image-updates', activeServerId], result);
    } finally {
      setChecking(false);
    }
  };

  return (
    <GlassCard delay={0.15}>
      <div className="relative z-10">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-white/55" />
            <span className="text-sm font-medium">Image Updates</span>
            {updates && updates.length > 0 && (
              <span className="text-xs px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/20">
                {updates.length}
              </span>
            )}
          </div>
          <button
            onClick={handleCheck}
            disabled={checking}
            className="btn-glass text-xs px-3 py-1.5 flex items-center gap-1.5 disabled:opacity-40"
          >
            {checking ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            Prüfen
          </button>
        </div>

        {!updates && !checking && (
          <p className="text-xs text-white/50 text-center py-4">Klicke &quot;Prüfen&quot; um nach Updates zu suchen</p>
        )}

        {checking && (
          <div className="flex items-center justify-center gap-2 py-4">
            <Loader2 className="w-4 h-4 animate-spin text-white/55" />
            <span className="text-xs text-white/55">Prüfe Images...</span>
          </div>
        )}

        {updates && updates.length === 0 && !checking && (
          <div className="flex items-center justify-center gap-2 py-4">
            <Check className="w-4 h-4 text-emerald-400" />
            <span className="text-xs text-emerald-400">Alle Images aktuell</span>
          </div>
        )}

        {updates && updates.length > 0 && (
          <div className="space-y-2">
            {updates.map((u, i) => (
              <motion.div
                key={u.containerId}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="py-2 px-3 rounded-lg bg-amber-500/[0.04] border border-amber-500/10"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{u.containerName}</p>
                    <p className="text-xs text-white/50 font-mono truncate">{u.image}</p>
                  </div>
                  <button
                    onClick={() => {
                      if (window.confirm(`${u.containerName} aktualisieren?\n\nDas Image wird geladen, der Container ersetzt und auf Health-Check geprüft. Schlägt das fehl, kommt der alte Container zurück.`)) pullMutation.mutate(u.containerId);
                    }}
                    disabled={laeuft || stand[u.containerId]?.art === 'ok'}
                    className="btn-glass text-xs px-3 py-2 min-h-[36px] text-amber-400 hover:bg-amber-500/10 flex items-center gap-1 flex-shrink-0 disabled:opacity-40"
                  >
                    {stand[u.containerId]?.art === 'laeuft' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                    {stand[u.containerId]?.art === 'laeuft' ? 'Läuft …' : 'Update'}
                  </button>
                </div>
                {stand[u.containerId]?.text && (
                  <p className={clsx('text-[11px] mt-1.5 flex items-start gap-1', stand[u.containerId].art === 'ok' ? 'text-emerald-400' : 'text-red-400')}>
                    {stand[u.containerId].art === 'ok' ? <Check className="w-3 h-3 mt-0.5 flex-shrink-0" /> : <AlertCircle className="w-3 h-3 mt-0.5 flex-shrink-0" />}
                    <span>{stand[u.containerId].text}</span>
                  </p>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </GlassCard>
  );
}
