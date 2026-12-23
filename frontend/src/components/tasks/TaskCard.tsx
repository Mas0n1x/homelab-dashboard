/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { SwipeRow } from '@/components/ui/SwipeRow';
import { clsx } from 'clsx';
import {
  Check, CalendarDays, Folder, Pencil, Trash2, GripVertical,
  ChevronDown, ListChecks, Play, RotateCcw, MoreHorizontal,
  ArrowUp, ArrowDown, CheckCircle2, Square, Timer,
} from 'lucide-react';
import type { Task, TaskStatus } from '@/lib/types';
import { PRIORITY_META, dueMeta, subtaskProgress } from './taskUtils';
import { formatHours, formatDuration, useElapsed } from '@/hooks/useTimer';
import { CoffeeCup } from '@/components/time/CoffeeCup';

/**
 * Spaltenraster der Zeilen-Darstellung (Desktop-Liste). Kopfzeile und Zeilen
 * teilen sich dasselbe Raster, damit die Spalten sauber untereinander stehen.
 * Ab `xl` kommen Projekt- und Zeitspalte dazu, darunter steht das Projekt
 * als Chip unter dem Titel.
 */
export const ROW_GRID =
  'grid items-center gap-x-3 ' +
  'grid-cols-[1.5rem_minmax(0,1fr)_6.25rem_8rem_7.25rem] ' +
  'xl:grid-cols-[1.5rem_minmax(0,1fr)_7rem_6.25rem_8rem_6.5rem_7.25rem]';

/** Kopfzeile der Zeilen-Darstellung. */
export function TaskListHeader() {
  const th = 'text-[10.5px] uppercase tracking-wider text-white/35 font-medium';
  return (
    <div className={clsx(ROW_GRID, 'px-4 pt-3 pb-2 border-b border-white/[0.05]')}>
      <span />
      <span className={th}>Aufgabe</span>
      <span className={clsx(th, 'hidden xl:block')}>Projekt</span>
      <span className={th}>Priorität</span>
      <span className={th}>Fällig</span>
      <span className={clsx(th, 'hidden xl:block')}>Zeit</span>
      <span />
    </div>
  );
}

interface TaskCardProps {
  task: Task;
  /** `card` = Karte (Handy, Board). `row` = Tabellenzeile (Desktop-Liste). */
  variant?: 'card' | 'row';
  onStatusChange: (status: TaskStatus) => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleSubtask: (subId: string, done: boolean) => void;
  /** Uhr auf dieser Aufgabe starten bzw. stoppen. */
  onToggleTimer?: () => void;
  /** Nur gesetzt, wenn manuelle Reihenfolge aktiv ist — Touch-Ersatz für Drag & Drop. */
  onMove?: (direction: -1 | 1) => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  /** Wischgesten (Erledigt/Löschen). In der Board-Ansicht aus: dort wird waagerecht zwischen Spalten gescrollt. */
  swipe?: boolean;
  draggable?: boolean;
  dragging?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragEnd?: () => void;
  onDragOver?: (e: React.DragEvent) => void;
}

interface MenuItem {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  tone?: 'danger';
  disabled?: boolean;
}

export function TaskCard({
  task,
  variant = 'card',
  onStatusChange,
  onEdit,
  onDelete,
  onToggleSubtask,
  onToggleTimer,
  onMove,
  canMoveUp = false,
  canMoveDown = false,
  swipe = true,
  draggable = false,
  dragging = false,
  onDragStart,
  onDragEnd,
  onDragOver,
}: TaskCardProps) {
  const [showSubtasks, setShowSubtasks] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const row = variant === 'row';
  const done = task.status === 'done';
  const prio = PRIORITY_META[task.priority];
  const due = done ? null : dueMeta(task.due_date);
  const progress = subtaskProgress(task);
  const alert = due?.tone === 'overdue';
  const doing = task.status === 'doing';

  const laeuft = !!task.timer_running;
  const soll = task.estimate_minutes ? task.estimate_minutes * 60 : null;
  // Nur abgeschlossene Abschnitte. Die laufende Sekunde zeigt <ZeitChip> selbst
  // an — sonst müsste die ganze Karte im Sekundentakt neu rendern.
  const erfasstBasis = task.tracked_seconds ?? 0;
  // Tassenfüllung: voll bei Start, leer wenn die Schätzung aufgebraucht ist.
  // Wird nur bei stehender Uhr gezeigt, `erfasstBasis` ist dann exakt.
  const fuellung = soll ? Math.max(0, 1 - erfasstBasis / soll) : 1;
  const zeitSichtbar = laeuft || erfasstBasis > 0 || soll !== null;

  const menuItems: MenuItem[] = [
    ...(onToggleTimer && !done
      ? [{
          label: laeuft ? 'Uhr stoppen' : 'Uhr starten',
          icon: laeuft ? <Square className="w-4 h-4" /> : <Timer className="w-4 h-4" />,
          onClick: onToggleTimer,
        }]
      : []),
    ...(task.status === 'open'
      ? [{ label: 'In Arbeit nehmen', icon: <Play className="w-4 h-4" />, onClick: () => onStatusChange('doing') }]
      : []),
    ...(task.status === 'doing'
      ? [{ label: 'Zurück zu Offen', icon: <RotateCcw className="w-4 h-4" />, onClick: () => onStatusChange('open') }]
      : []),
    {
      label: done ? 'Wieder öffnen' : 'Als erledigt markieren',
      icon: done ? <RotateCcw className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />,
      onClick: () => onStatusChange(done ? 'open' : 'done'),
    },
    { label: 'Bearbeiten', icon: <Pencil className="w-4 h-4" />, onClick: onEdit },
    ...(onMove
      ? [
          { label: 'Nach oben', icon: <ArrowUp className="w-4 h-4" />, onClick: () => onMove(-1), disabled: !canMoveUp },
          { label: 'Nach unten', icon: <ArrowDown className="w-4 h-4" />, onClick: () => onMove(1), disabled: !canMoveDown },
        ]
      : []),
    { label: 'Löschen', icon: <Trash2 className="w-4 h-4" />, onClick: onDelete, tone: 'danger' as const },
  ];

  // ─── Bausteine, die Karte und Zeile gemeinsam nutzen ───

  const checkButton = (
    <button
      onClick={() => onStatusChange(done ? 'open' : 'done')}
      title={done ? 'Wieder öffnen' : 'Als erledigt markieren'}
      aria-label={done ? 'Wieder öffnen' : 'Als erledigt markieren'}
      className="-m-3 p-3 md:-m-1.5 md:p-1.5 flex-shrink-0"
    >
      <span
        className={clsx(
          'flex w-[22px] h-[22px] sm:w-5 sm:h-5 rounded-full border-[1.5px] items-center justify-center transition-all duration-200',
          done
            ? 'bg-emerald-500 border-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.4)]'
            : 'border-white/25 text-transparent hover:border-accent-light hover:text-accent-light/70 hover:bg-accent/10',
        )}
      >
        <Check className="w-3 h-3" strokeWidth={3} />
      </span>
    </button>
  );

  const titleButton = (
    <button onClick={onEdit} className="block w-full text-left" title="Aufgabe bearbeiten">
      <span
        className={clsx(
          'block font-medium leading-snug break-words',
          row ? 'text-[14px] truncate' : 'text-[14.5px] sm:text-[14px]',
          done ? 'line-through text-white/50' : 'text-white/95',
        )}
      >
        {task.title}
      </span>
    </button>
  );

  const prioChip = (
    <span className={clsx('text-[11px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1.5 whitespace-nowrap', prio.chip)}>
      <span className={clsx('w-1.5 h-1.5 rounded-full', prio.dot)} />
      {prio.label}
    </span>
  );

  const projectChip = task.project ? (
    <span className="text-[11px] px-2 py-0.5 rounded-full border bg-white/[0.04] border-white/[0.08] text-white/65 inline-flex items-center gap-1 max-w-full">
      <Folder className="w-2.5 h-2.5 flex-shrink-0" />
      <span className="truncate">{task.project}</span>
    </span>
  ) : null;

  const dueChip = due ? (
    <span className={clsx('text-[11px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1 whitespace-nowrap max-w-full', due.className)}>
      <CalendarDays className="w-2.5 h-2.5 flex-shrink-0" />
      <span className="truncate">{due.label}</span>
    </span>
  ) : null;

  const subChip = progress.total > 0 ? (
    <button
      onClick={() => setShowSubtasks(v => !v)}
      className="text-[11px] px-2 py-0.5 rounded-full border bg-white/[0.04] border-white/[0.08] text-white/65 hover:text-white/85 hover:border-white/[0.18] inline-flex items-center gap-1 transition-colors tabular-nums"
    >
      <ListChecks className="w-2.5 h-2.5" />
      {progress.done}/{progress.total}
      <ChevronDown className={clsx('w-2.5 h-2.5 transition-transform', showSubtasks && 'rotate-180')} />
    </button>
  ) : null;

  const zeitChip = zeitSichtbar
    ? <ZeitChip running={laeuft} baseSeconds={erfasstBasis} estimateSeconds={soll} />
    : null;

  const timerButton = onToggleTimer && !done ? (
    <button
      onClick={onToggleTimer}
      title={laeuft ? 'Uhr stoppen' : 'Uhr auf dieser Aufgabe starten'}
      aria-label={laeuft ? 'Uhr stoppen' : 'Uhr starten'}
      className={clsx(
        'flex-shrink-0 -m-2 p-2 md:m-0 md:p-1.5 rounded-xl transition-colors',
        laeuft
          ? 'text-red-300 hover:bg-red-500/12'
          : 'text-white/50 hover:text-accent-light hover:bg-accent/10',
      )}
    >
      {laeuft
        ? <Square className="w-4 h-4 fill-current" />
        : <CoffeeCup fill={fuellung} size={22} className="text-current" />}
    </button>
  ) : null;

  const checklist = showSubtasks && progress.total > 0 && (
    <div className={clsx('space-y-0.5', row ? 'mt-1.5 max-w-xl' : 'mt-2')}>
      {task.subtasks.map(sub => (
        <button
          key={sub.id}
          onClick={() => onToggleSubtask(sub.id, !sub.done)}
          className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-lg text-left hover:bg-white/[0.04] transition-colors"
        >
          <span
            className={clsx(
              'w-4 h-4 rounded border flex items-center justify-center flex-shrink-0',
              sub.done ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'border-white/20 text-transparent',
            )}
          >
            <Check className="w-2.5 h-2.5" />
          </span>
          <span className={clsx('text-[12px] truncate', sub.done ? 'line-through text-white/50' : 'text-white/70')}>
            {sub.title}
          </span>
        </button>
      ))}
    </div>
  );

  const actionBtn = 'p-1.5 rounded-lg text-white/50 transition-colors';
  const hoverActions = (
    <>
      {task.status === 'open' && (
        <button onClick={() => onStatusChange('doing')} title="In Arbeit nehmen" className={clsx(actionBtn, 'hover:text-cyan-300 hover:bg-cyan-500/10')}>
          <Play className="w-3.5 h-3.5" />
        </button>
      )}
      {task.status === 'doing' && (
        <button onClick={() => onStatusChange('open')} title="Zurück zu Offen" className={clsx(actionBtn, 'hover:text-white/70 hover:bg-white/[0.06]')}>
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}
      <button onClick={onEdit} title="Bearbeiten" className={clsx(actionBtn, 'hover:text-accent-light hover:bg-accent/10')}>
        <Pencil className="w-3.5 h-3.5" />
      </button>
      <button onClick={onDelete} title="Löschen" className={clsx(actionBtn, 'hover:text-red-400 hover:bg-red-500/10')}>
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </>
  );

  // ─── Zeilen-Darstellung (Desktop-Liste) ───

  if (row) {
    return (
      <div
        draggable={draggable}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragOver={onDragOver}
        className={clsx(
          ROW_GRID,
          'group relative px-4 py-2.5 transition-colors duration-150',
          alert ? 'bg-red-500/[0.045] hover:bg-red-500/[0.08]'
            : doing ? 'bg-cyan-500/[0.04] hover:bg-cyan-500/[0.07]'
            : 'hover:bg-white/[0.035]',
          dragging && 'opacity-40',
          done && 'opacity-55',
          draggable && 'cursor-grab active:cursor-grabbing select-none',
        )}
      >
        <span className={clsx('absolute left-0 inset-y-2 w-[3px] rounded-r-full', prio.dot, done && 'opacity-25')} />

        {checkButton}

        <div className="min-w-0">
          {titleButton}
          {(task.notes || task.project || progress.total > 0) && (
            <div className="flex items-center gap-2 mt-0.5 min-w-0">
              {task.project && <span className="xl:hidden text-[11px] text-white/45 truncate flex-shrink-0 max-w-[10rem]">{task.project}</span>}
              {task.notes && <p className="text-[12px] text-white/40 truncate min-w-0">{task.notes}</p>}
              {subChip && <span className="flex-shrink-0">{subChip}</span>}
            </div>
          )}
          {progress.total > 0 && (
            <div className="mt-1.5 h-[3px] w-28 rounded-full bg-white/[0.06] overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-accent/80 to-accent-light transition-all duration-300" style={{ width: `${progress.percent}%` }} />
            </div>
          )}
          {checklist}
        </div>

        <div className="hidden xl:flex min-w-0">{projectChip ?? <span className="text-white/20 text-[12px]">–</span>}</div>
        <div className="flex">{prioChip}</div>
        <div className="min-w-0">{dueChip ?? <span className="text-white/20 text-[12px]">–</span>}</div>
        <div className="hidden xl:flex min-w-0">{zeitChip ?? <span className="text-white/20 text-[12px]">–</span>}</div>

        <div className="flex items-center justify-end gap-0.5">
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            {hoverActions}
          </div>
          {timerButton ?? <span className="w-[34px]" />}
        </div>
      </div>
    );
  }

  // ─── Karten-Darstellung (Handy, Board) ───

  return (
    <SwipeRow
      className="rounded-2xl"
      aus={!swipe}
      rechts={{
        label: done ? 'Öffnen' : 'Erledigt',
        icon: done ? <RotateCcw className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />,
        farbe: done ? 'rgb(79 70 229)' : 'rgb(5 150 105)',
        onTrigger: () => onStatusChange(done ? 'open' : 'done'),
      }}
      links={{ label: 'Löschen', icon: <Trash2 className="w-5 h-5" />, farbe: 'rgb(220 38 38)', onTrigger: onDelete }}
    >
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      className={clsx(
        'group relative rounded-2xl border p-3 sm:p-3.5 transition-all duration-200',
        'bg-gradient-to-br from-white/[0.04] to-white/[0.015] shadow-[0_1px_0_rgba(255,255,255,0.04)_inset]',
        alert
          ? 'border-red-500/25 from-red-500/[0.07] to-red-500/[0.02]'
          : doing
            ? 'border-cyan-400/20 from-cyan-500/[0.06] to-white/[0.015]'
            : 'border-white/[0.07]',
        'hover:from-white/[0.07] hover:to-white/[0.03] hover:border-white/[0.14] hover:shadow-lg hover:shadow-black/20',
        dragging && 'opacity-40',
        done && 'opacity-55',
        draggable && 'cursor-grab active:cursor-grabbing select-none',
      )}
    >
      <span className={clsx('absolute left-1 top-3.5 bottom-3.5 w-[3px] rounded-full', prio.dot, done && 'opacity-25')} />

      <div className="flex items-start gap-3 pl-2.5">
        {checkButton}

        <div className="flex-1 min-w-0">
          {titleButton}

          {task.notes && (
            <p className="text-[12.5px] leading-relaxed text-white/50 mt-1 line-clamp-2 whitespace-pre-wrap break-words">
              {task.notes}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
            {prioChip}
            {doing && (
              <span className="hidden sm:flex text-[11px] px-2 py-0.5 rounded-full border bg-cyan-500/12 border-cyan-400/25 text-cyan-300 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                In Arbeit
              </span>
            )}
            {projectChip && <span className="max-w-[10rem] inline-flex">{projectChip}</span>}
            {dueChip}
            {subChip}
            {zeitChip}
          </div>

          {progress.total > 0 && (
            <div className="mt-2.5 h-1 rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-accent/80 to-accent-light transition-all duration-300"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          )}

          {checklist}
        </div>

        {/* Uhr: als einzige Aktion IMMER sichtbar (auch am Telefon). */}
        {timerButton}

        <div className="hidden md:flex items-center gap-0.5 absolute right-2 top-2 z-10 rounded-xl border border-white/[0.1] bg-[var(--panel-bg)] backdrop-blur p-0.5 shadow-lg shadow-black/30 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto transition-opacity">
          {hoverActions}
          {draggable && (
            <span className="p-1.5 text-white/50" title="Ziehen zum Sortieren">
              <GripVertical className="w-3.5 h-3.5" />
            </span>
          )}
        </div>

        <button
          onClick={() => setMenuOpen(true)}
          aria-label="Aktionen"
          className="md:hidden -m-2.5 p-2.5 rounded-lg text-white/50 active:bg-white/[0.08] flex-shrink-0"
        >
          <MoreHorizontal className="w-5 h-5" />
        </button>
      </div>

      {/* Aktionsmenü (nur mobil) als Bottom-Sheet — im Portal, damit weder Wischgeste
          noch abgerundete Karte es beschneiden. */}
      {menuOpen && typeof document !== 'undefined' && createPortal(
        <div className="md:hidden fixed inset-0 z-[80]" role="dialog" aria-label="Aktionen">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMenuOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-white/[0.1] bg-[var(--modal-bg)] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="mx-auto mt-2.5 mb-1 h-1 w-10 rounded-full bg-white/20" />
            <p className="px-5 pt-1 pb-2 text-[13px] text-white/50 truncate">{task.title}</p>
            {menuItems.map(item => (
              <button
                key={item.label}
                disabled={item.disabled}
                onClick={() => { setMenuOpen(false); item.onClick(); }}
                className={clsx(
                  'w-full flex items-center gap-3 px-5 min-h-[52px] text-[15px] text-left transition-colors disabled:opacity-25',
                  item.tone === 'danger' ? 'text-red-300 active:bg-red-500/10' : 'text-white/80 active:bg-white/[0.06]',
                )}
              >
                <span className="flex-shrink-0 opacity-70">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </div>
    </SwipeRow>
  );
}

/**
 * Zeit-Badge der Karte. Bei laufender Uhr tickt es sekündlich — deshalb als
 * eigene Blatt-Komponente, damit nur diese eine Karte neu rendert und nicht
 * die ganze Liste (was das Drag & Drop abbräche).
 */
function ZeitChip({
  running,
  baseSeconds,
  estimateSeconds,
}: {
  running: boolean;
  baseSeconds: number;
  estimateSeconds: number | null;
}) {
  return running
    ? <ZeitChipLive baseSeconds={baseSeconds} estimateSeconds={estimateSeconds} />
    : <ZeitChipAnzeige seconds={baseSeconds} estimateSeconds={estimateSeconds} running={false} />;
}

function ZeitChipLive({ baseSeconds, estimateSeconds }: { baseSeconds: number; estimateSeconds: number | null }) {
  const { elapsed } = useElapsed();
  return <ZeitChipAnzeige seconds={baseSeconds + elapsed} estimateSeconds={estimateSeconds} running />;
}

function ZeitChipAnzeige({
  seconds,
  estimateSeconds,
  running,
}: {
  seconds: number;
  estimateSeconds: number | null;
  running: boolean;
}) {
  const ueberzogen = estimateSeconds !== null && seconds > estimateSeconds;
  return (
    <span
      className={clsx(
        'text-[11px] px-2 py-0.5 rounded-full border flex items-center gap-1 tabular-nums whitespace-nowrap',
        running
          ? 'bg-accent/15 border-accent/30 text-accent-light'
          : ueberzogen
            ? 'bg-amber-500/12 border-amber-400/25 text-amber-300'
            : 'bg-white/[0.04] border-white/[0.08] text-white/65',
      )}
      title={estimateSeconds !== null ? `Erfasst gegen Schätzung (${Math.round(estimateSeconds / 60)} Min.)` : 'Erfasste Zeit'}
    >
      <Timer className="w-2.5 h-2.5 flex-shrink-0" />
      {running ? formatDuration(seconds) : formatHours(seconds)}
      {estimateSeconds !== null && <span className="opacity-60">/ {formatHours(estimateSeconds)}</span>}
    </span>
  );
}
