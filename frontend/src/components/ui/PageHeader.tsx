/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { motion } from 'framer-motion';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, icon, actions }: PageHeaderProps) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="flex items-center justify-between gap-3 mb-5 sm:mb-6"
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && (
          <div className="page-icon">{icon}</div>
        )}
        <div className="min-w-0">
          <h1 className="page-title truncate">{title}</h1>
          {/* Untertitel mobil einzeilig halten, sonst schiebt er die Aktionen weg */}
          {subtitle && <p className={`text-[12px] sm:text-sm text-white/55 mt-0.5 truncate sm:whitespace-normal ${actions ? 'hidden min-[480px]:block' : ''}`}>{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2 flex-shrink-0">{actions}</div>}
    </motion.div>
  );
}
