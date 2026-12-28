/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ListChecks, Plus, Search, LayoutList, Columns3, Trash2, ChevronDown,
  Inbox, SlidersHorizontal, RotateCcw, X, Timer, Circle, Play, CalendarDays,
  AlertTriangle, CheckCircle2, Folder,
} from 'lucide-react';
import { PageTransition } from '@/components/ui/PageTransition';
import { PageHeader } from '@/components/ui/PageHeader';
import { GlassCard } from '@/components/ui/GlassCard';
import { TaskCard, TaskListHeader } from '@/components/tasks/TaskCard';
import { TaskModal } from '@/components/tasks/TaskModal';
import {
  DUE_BUCKET_META, DUE_BUCKET_ORDER, GROUP_LABELS, PRIORITY_META, PRIORITY_ORDER,
  SORT_LABELS, STATUS_META, dueBucket, dueMeta, isDueToday, isOverdue, matchesQuickFilter,
  parseQuickInput, sortTasks,
  type GroupMode, type QuickFilter, type SortMode,
} from '@/components/tasks/taskUtils';
import * as api from '@/lib/api';
import { useTimer } from '@/hooks/useTimer';
import { TimeTracking } from '@/components/time/TimeTracking';
import { FocusCup } from '@/components/time/FocusCup';
import type { Task, TaskInput, TaskPriority, TaskStatus } from '@/lib/types';

type ViewMode = 'list' | 'board';

interface DropTarget {
  status: TaskStatus;
  beforeId: string | null;
}

/** Ein Abschnitt der Listenansicht. `status` ist nur bei Status-Gruppierung gesetzt (Drop-Ziel). */
interface TaskGroup {
  key: string;
  label: string;
  dot: string;
  tasks: Task[];
  status?: TaskStatus;
  emptyText: string;
}

const BOARD_COLUMNS: TaskStatus[] = ['open', 'doing', 'done'];

/** Kennzahl-Kacheln — zugleich die Schnellfilter. */
const KPI_STYLES: Record<QuickFilter, { icon: React.ReactNode; tint: string; active: string }> = {
  all: { icon: <ListChecks className="w-4 h-4" />, tint: 'bg-white/[0.08] text-white/80', active: 'bg-white/[0.09] border-white/30' },
  open: { icon: <Circle className="w-4 h-4" />, tint: 'bg-indigo-500/15 text-indigo-300', active: 'bg-indigo-500/[0.10] border-indigo-400/45' },
  doing: { icon: <Play className="w-4 h-4" />, tint: 'bg-cyan-500/15 text-cyan-300', active: 'bg-cyan-500/[0.10] border-cyan-400/45' },
  today: { icon: <CalendarDays className="w-4 h-4" />, tint: 'bg-amber-500/15 text-amber-300', active: 'bg-amber-500/[0.10] border-amber-400/45' },
  overdue: { icon: <AlertTriangle className="w-4 h-4" />, tint: 'bg-red-500/15 text-red-300', active: 'bg-red-500/[0.10] border-red-400/45' },
  done: { icon: <CheckCircle2 className="w-4 h-4" />, tint: 'bg-emerald-500/15 text-emerald-300', active: 'bg-emerald-500/[0.10] border-emerald-400/45' },
};

export default function TasksPage() {
  const queryClient = useQueryClient();
  // Bewusst OHNE useElapsed(): der Sekundentakt hier oben würde die ganze Liste
  // jede Sekunde neu rendern und damit das Drag & Drop abbrechen. Die laufende
  // Zeit zeigen die Blatt-Komponenten (Tasse, Karten-Badge) selbst an.
  const { running, start, stop, isBusy } = useTimer();

  const [section, setSection] = useState<'aufgaben' | 'zeiten'>('aufgaben');
  const [view, setView] = useState<ViewMode>('list');
  const [sort, setSort] = useState<SortMode>('manual');
  const [group, setGroup] = useState<GroupMode>('status');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'' | TaskPriority>('');
  const [showFilters, setShowFilters] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [quick, setQuick] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [vorlage, setVorlage] = useState<TaskInput | null>(null);
  const [editing, setEditing] = useState<Task | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  // Drag & Drop gibt es nur mit Maus — HTML5-DnD löst auf Touch nichts aus.
  // Dort übernehmen „Nach oben/unten" im Karten-Menü.
  //
  // `any-pointer: fine` statt `pointer: fine`: an einem Desktop mit Touch-Monitor
  // (oder Grafiktablett) meldet Windows den PRIMÄR-Zeiger oft als `coarse`,
  // obwohl eine Maus dranhängt — dann war Drag & Drop fälschlich komplett aus.
  const [isDesktop, setIsDesktop] = useState(false);
  // Ab 1024 px gibt es die Tabellenzeilen statt der Karten.
  const [isWide, setIsWide] = useState(false);

  // Ansicht, Sortierung und Gruppierung pro Browser merken
  useEffect(() => {
    const savedView = localStorage.getItem('tasks-view');
    if (savedView === 'board' || savedView === 'list') setView(savedView);
    const savedSort = localStorage.getItem('tasks-sort');
    if (savedSort && savedSort in SORT_LABELS) setSort(savedSort as SortMode);
    const savedGroup = localStorage.getItem('tasks-group');
    if (savedGroup && savedGroup in GROUP_LABELS) setGroup(savedGroup as GroupMode);

    const mq = window.matchMedia('(min-width: 768px) and (any-pointer: fine)');
    const apply = () => setIsDesktop(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    const wide = window.matchMedia('(min-width: 1024px)');
    const applyWide = () => setIsWide(wide.matches);
    applyWide();
    wide.addEventListener('change', applyWide);
    return () => { mq.removeEventListener('change', apply); wide.removeEventListener('change', applyWide); };
  }, []);

  const changeView = (next: ViewMode) => { setView(next); localStorage.setItem('tasks-view', next); };
  const changeSort = (next: SortMode) => { setSort(next); localStorage.setItem('tasks-sort', next); };
  const changeGroup = (next: GroupMode) => { setGroup(next); localStorage.setItem('tasks-group', next); };

  const { data, isLoading } = useQuery({
    queryKey: ['tasks'],
    queryFn: () => api.getTasks(),
    staleTime: 10000,
  });

  const tasks = useMemo(() => data?.tasks ?? [], [data]);
  const projects = data?.projects ?? [];

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['tasks'] });

  const createMutation = useMutation({
    mutationFn: async ({ input, subtasks }: { input: TaskInput; subtasks: string[] }) => {
      const task = await api.addTask(input);
      for (const title of subtasks) await api.addSubtask(task.id, title);
      return task;
    },
    onSuccess: () => { invalidate(); setModalOpen(false); setEditing(null); setVorlage(null); setQuick(''); },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<TaskInput> }) => api.updateTask(id, input),
    onSuccess: () => invalidate(),
  });

  const saveMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<TaskInput> }) => api.updateTask(id, input),
    onSuccess: () => { invalidate(); setModalOpen(false); setEditing(null); },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteTask(id),
    onSuccess: () => invalidate(),
  });

  const clearDoneMutation = useMutation({
    mutationFn: () => api.clearDoneTasks(),
    onSuccess: () => invalidate(),
  });

  const addSubtaskMutation = useMutation({
    mutationFn: ({ taskId, title }: { taskId: string; title: string }) => api.addSubtask(taskId, title),
    onSuccess: () => invalidate(),
  });

  const toggleSubtaskMutation = useMutation({
    mutationFn: ({ subId, done }: { subId: string; done: boolean }) => api.updateSubtask(subId, { done }),
    onSuccess: () => invalidate(),
  });

  const deleteSubtaskMutation = useMutation({
    mutationFn: (subId: string) => api.deleteSubtask(subId),
    onSuccess: () => invalidate(),
  });

  const reorderMutation = useMutation({
    mutationFn: (items: { id: string; status: TaskStatus; sortOrder: number }[]) => api.reorderTasks(items),
    onSuccess: () => invalidate(),
    onError: () => invalidate(),
  });

  // Status-Wechsel optimistisch, damit das Abhaken sofort sitzt.
  const changeStatus = (task: Task, status: TaskStatus) => {
    queryClient.setQueryData<{ tasks: Task[]; projects: string[] }>(['tasks'], old => {
      if (!old) return old;
      return {
        ...old,
        tasks: old.tasks.map(t => t.id === task.id
          ? { ...t, status, completed_at: status === 'done' ? new Date().toISOString() : null }
          : t),
      };
    });
    updateMutation.mutate({ id: task.id, input: { status } });
  };

  const toggleSubtask = (subId: string, done: boolean) => {
    queryClient.setQueryData<{ tasks: Task[]; projects: string[] }>(['tasks'], old => {
      if (!old) return old;
      return {
        ...old,
        tasks: old.tasks.map(t => ({
          ...t,
          subtasks: t.subtasks.map(s => s.id === subId ? { ...s, done: done ? 1 : 0 } : s),
        })),
      };
    });
    toggleSubtaskMutation.mutate({ subId, done });
  };

  // Die Schnelleingabe öffnet gleich das volle Fenster, damit alle Details beim
  // Anlegen mitgehen. Noch einmal Enter im Titel legt sofort an.
  const quickAdd = () => {
    const parsed = parseQuickInput(quick);
    if (!parsed.title) return;
    setEditing(null);
    setVorlage({
      title: parsed.title,
      project: parsed.project || '',
      priority: parsed.priority || 'medium',
      dueDate: parsed.dueDate || null,
    });
    setModalOpen(true);
  };

  const confirmDelete = (task: Task) => {
    if (confirm(`„${task.title}" wirklich löschen?`)) deleteMutation.mutate(task.id);
  };

  // ─── Filter & Kennzahlen ───

  // Erst Suche + Detailfilter (davon leiten sich die Zähler der Chips ab),
  // danach der Schnellfilter — sonst zeigt jeder Chip nur noch sich selbst.
  const scoped = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter(t => {
      if (projectFilter && t.project !== projectFilter) return false;
      if (priorityFilter && t.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q) ||
        (t.project || '').toLowerCase().includes(q) ||
        t.subtasks.some(s => s.title.toLowerCase().includes(q))
      );
    });
  }, [tasks, search, projectFilter, priorityFilter]);

  const counts = useMemo(() => ({
    all: scoped.length,
    open: scoped.filter(t => t.status === 'open').length,
    doing: scoped.filter(t => t.status === 'doing').length,
    today: scoped.filter(isDueToday).length,
    overdue: scoped.filter(isOverdue).length,
    done: scoped.filter(t => t.status === 'done').length,
  }), [scoped]);

  const filtered = useMemo(
    () => scoped.filter(t => matchesQuickFilter(t, quickFilter)),
    [scoped, quickFilter],
  );

  const percentDone = counts.all === 0 ? 0 : Math.round((counts.done / counts.all) * 100);

  const activeFilters =
    (projectFilter ? 1 : 0) + (priorityFilter ? 1 : 0) +
    (sort !== 'manual' ? 1 : 0) + (group !== 'status' ? 1 : 0);

  const resetFilters = () => {
    setProjectFilter('');
    setPriorityFilter('');
    changeSort('manual');
    changeGroup('status');
  };

  const byStatus = (status: TaskStatus) => sortTasks(filtered.filter(t => t.status === status), sort);

  // Manuelles Sortieren ergibt nur in der Status-Gruppierung Sinn — sonst
  // stünden Karten unterschiedlicher Spalten in einem Abschnitt.
  const manualOrder = sort === 'manual' && (view === 'board' || group === 'status');
  const dragEnabled = manualOrder && isDesktop;

  // ─── Abschnitte der Listenansicht ───

  const activeTasks = useMemo(() => filtered.filter(t => t.status !== 'done'), [filtered]);
  const doneTasks = useMemo(() => sortTasks(filtered.filter(t => t.status === 'done'), sort), [filtered, sort]);

  // Große Kaffeetasse: alle „In Arbeit"-Aufgaben, unabhängig vom Schnellfilter.
  const doingTasks = useMemo(
    () => sortTasks(tasks.filter(t => t.status === 'doing'), sort),
    [tasks, sort],
  );
  const showFocusCup = doingTasks.length > 0 && (quickFilter === 'all' || quickFilter === 'doing');

  const focusStart = (task: Task) => start({ taskId: task.id });
  const focusPause = () => stop();
  const focusStop = (task: Task) => {
    if (task.timer_running) stop();
    changeStatus(task, 'done');
  };

  const groups: TaskGroup[] = useMemo(() => {
    if (group === 'status') {
      return (['doing', 'open'] as TaskStatus[]).map(status => ({
        key: status,
        label: STATUS_META[status].label,
        dot: STATUS_META[status].dot,
        status,
        tasks: sortTasks(activeTasks.filter(t => t.status === status), sort),
        emptyText: status === 'doing' ? 'Nichts in Arbeit' : 'Keine offenen Aufgaben',
      }));
    }

    if (group === 'due') {
      return DUE_BUCKET_ORDER
        .map(bucket => ({
          key: bucket,
          label: DUE_BUCKET_META[bucket].label,
          dot: DUE_BUCKET_META[bucket].dot,
          tasks: sortTasks(activeTasks.filter(t => dueBucket(t) === bucket), sort),
          emptyText: 'Nichts hier',
        }))
        .filter(g => g.tasks.length > 0);
    }

    const names = Array.from(new Set(activeTasks.map(t => t.project || '')))
      .sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'de')));
    return names.map(name => ({
      key: name || '__none__',
      label: name || 'Ohne Projekt',
      dot: name ? 'bg-accent-light' : 'bg-white/25',
      tasks: sortTasks(activeTasks.filter(t => (t.project || '') === name), sort),
      emptyText: 'Nichts hier',
    }));
  }, [group, activeTasks, sort]);

  // ─── Umsortieren (Drag & Drop am Desktop, Menü auf Touch) ───

  const applyOrder = (items: { id: string; status: TaskStatus; sortOrder: number }[]) => {
    queryClient.setQueryData<{ tasks: Task[]; projects: string[] }>(['tasks'], old => {
      if (!old) return old;
      const map = new Map(items.map(i => [i.id, i]));
      return {
        ...old,
        tasks: old.tasks.map(t => {
          const hit = map.get(t.id);
          if (!hit) return t;
          return {
            ...t,
            status: hit.status,
            sort_order: hit.sortOrder,
            completed_at: hit.status === 'done' ? (t.completed_at ?? new Date().toISOString()) : null,
          };
        }),
      };
    });
    reorderMutation.mutate(items);
  };

  const applyReorder = (id: string, status: TaskStatus, beforeId: string | null) => {
    const dragged = tasks.find(t => t.id === id);
    if (!dragged) return;
    if (dragged.status === status && (beforeId === id || beforeId === null)) {
      // Kein sichtbarer Wechsel, wenn die Karte an ihrer eigenen Position landet.
      const column = tasks.filter(t => t.status === status).sort((a, b) => a.sort_order - b.sort_order);
      if (beforeId === null && column[column.length - 1]?.id === id) return;
      if (beforeId === id) return;
    }

    const column = tasks
      .filter(t => t.status === status && t.id !== id)
      .sort((a, b) => a.sort_order - b.sort_order);
    const idx = beforeId ? column.findIndex(t => t.id === beforeId) : -1;
    const insertAt = idx < 0 ? column.length : idx;
    const nextOrder = [...column.slice(0, insertAt), dragged, ...column.slice(insertAt)];
    applyOrder(nextOrder.map((t, i) => ({ id: t.id, status, sortOrder: i })));
  };

  /** Zwei benachbarte *sichtbare* Karten tauschen — auch wenn dazwischen gefilterte liegen. */
  const moveWithin = (list: Task[], index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    const a = list[index];
    const b = list[target];
    if (a.status !== b.status) return;

    const column = tasks.filter(t => t.status === a.status).sort((x, y) => x.sort_order - y.sort_order);
    const ia = column.findIndex(t => t.id === a.id);
    const ib = column.findIndex(t => t.id === b.id);
    if (ia < 0 || ib < 0) return;

    const next = [...column];
    next[ia] = b;
    next[ib] = a;
    applyOrder(next.map((t, i) => ({ id: t.id, status: a.status, sortOrder: i })));
  };

  const handleDrop = (status: TaskStatus) => {
    if (!dragId) return;
    const beforeId = dropTarget && dropTarget.status === status ? dropTarget.beforeId : null;
    applyReorder(dragId, status, beforeId);
    setDragId(null);
    setDropTarget(null);
  };

  // ─── Darstellung ───

  const rowList = view === 'list' && isWide;

  const renderList = (list: Task[], emptyText: string, status?: TaskStatus, fill = false) => {
    const dropActive = !!status && dragEnabled && !!dragId && dropTarget?.status === status;
    // Die ganze Fläche muss Drop-Ziel sein, nicht nur die Karten darin — sonst
    // landet ein Spaltenwechsel in eine (fast) leere Spalte auf dem Rand und die
    // Karte springt zurück.
    const dropZone = !!status && dragEnabled;
    return (
      <div
        onDragEnter={e => { if (dropZone && dragId) e.preventDefault(); }}
        onDragOver={e => {
          if (dropZone && dragId) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setDropTarget({ status: status!, beforeId: null });
          }
        }}
        onDrop={e => { if (status) { e.preventDefault(); handleDrop(status); } }}
        className={clsx(
          rowList ? 'divide-y divide-white/[0.05]' : 'space-y-2.5 rounded-2xl',
          'transition-colors',
          fill && 'h-full',
          dropZone && 'min-h-[64px]',
          dropActive && 'bg-accent/[0.06] ring-1 ring-inset ring-accent/25',
        )}
      >
        {list.length === 0 ? (
          <div className={clsx('text-center', dropZone ? 'py-10' : 'py-8')}>
            <div className="w-10 h-10 mx-auto mb-2.5 rounded-full bg-white/[0.04] border border-white/[0.06] flex items-center justify-center">
              <Inbox className="w-[18px] h-[18px] text-white/40" />
            </div>
            <p className="text-[12.5px] text-white/50">{emptyText}</p>
          </div>
        ) : (
          list.map((task, i) => (
            <div key={task.id}>
              {/* Einfüge-Markierung */}
              <div
                className={clsx(
                  'h-[2px] rounded-full transition-all duration-150',
                  dropActive && dropTarget?.beforeId === task.id ? 'bg-accent-light/70 mb-2' : 'bg-transparent'
                )}
              />
              <TaskCard
                task={task}
                variant={rowList ? 'row' : 'card'}
                onStatusChange={s => changeStatus(task, s)}
                onEdit={() => { setEditing(task); setModalOpen(true); }}
                onDelete={() => confirmDelete(task)}
                onToggleSubtask={toggleSubtask}
                onToggleTimer={() => (task.timer_running ? stop() : start({ taskId: task.id }))}
                onMove={manualOrder ? dir => moveWithin(list, i, dir) : undefined}
                canMoveUp={i > 0}
                canMoveDown={i < list.length - 1}
                swipe={view === 'list'}
                draggable={dragEnabled && !!status}
                dragging={dragId === task.id}
                onDragStart={e => {
                  setDragId(task.id);
                  e.dataTransfer.effectAllowed = 'move';
                  // Firefox startet den Zug nur, wenn Daten gesetzt sind.
                  e.dataTransfer.setData('text/plain', task.id);
                }}
                onDragEnd={() => { setDragId(null); setDropTarget(null); }}
                onDragOver={e => {
                  if (!status || !dragEnabled || !dragId || dragId === task.id) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setDropTarget({ status, beforeId: task.id });
                }}
              />
            </div>
          ))
        )}
      </div>
    );
  };

  const chips: { id: QuickFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Alle', count: counts.all },
    { id: 'open', label: 'Offen', count: counts.open },
    { id: 'doing', label: 'In Arbeit', count: counts.doing },
    { id: 'today', label: 'Heute', count: counts.today },
    { id: 'overdue', label: 'Überfällig', count: counts.overdue },
    { id: 'done', label: 'Erledigt', count: counts.done },
  ];

  // ─── Seitenspalte (ab 2xl) ───

  const upcoming = useMemo(
    () => tasks
      .filter(t => t.status !== 'done' && t.due_date)
      .sort((a, b) => a.due_date!.localeCompare(b.due_date!))
      .slice(0, 6),
    [tasks],
  );

  const projectStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      if (!t.project) continue;
      map.set(t.project, (map.get(t.project) ?? 0) + (t.status === 'done' ? 0 : 1));
    }
    return Array.from(map.entries())
      .map(([name, open]) => ({ name, open }))
      .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, 'de'));
  }, [tasks]);

  const prioStats = useMemo(
    () => PRIORITY_ORDER.map(p => ({ p, n: tasks.filter(t => t.status !== 'done' && t.priority === p).length })),
    [tasks],
  );

  const RING = 2 * Math.PI * 44;
  const asideHead = 'text-[11px] uppercase tracking-wider text-white/45 font-semibold mb-3';

  const aside = (
    <aside className="hidden 2xl:block space-y-4 sticky top-[4.5rem]">
      <GlassCard>
        <div className="flex items-center gap-5">
          <div className="relative w-[104px] h-[104px] flex-shrink-0">
            <svg viewBox="0 0 104 104" className="w-full h-full -rotate-90">
              <circle cx="52" cy="52" r="44" fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="8" />
              <circle
                cx="52" cy="52" r="44" fill="none" stroke="rgb(52 211 153)" strokeWidth="8" strokeLinecap="round"
                strokeDasharray={`${(percentDone / 100) * RING} ${RING}`}
                className="transition-all duration-700"
                style={{ filter: 'drop-shadow(0 0 6px rgba(52,211,153,0.45))' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-semibold tabular-nums leading-none">{percentDone}<span className="text-sm text-white/45">%</span></span>
              <span className="text-[10.5px] text-white/45 mt-1">erledigt</span>
            </div>
          </div>
          <dl className="flex-1 space-y-2.5 text-[13px]">
            {([
              ['Offen', counts.open, STATUS_META.open.dot],
              ['In Arbeit', counts.doing, STATUS_META.doing.dot],
              ['Erledigt', counts.done, STATUS_META.done.dot],
            ] as const).map(([label, n, dot]) => (
              <div key={label} className="flex items-center gap-2.5">
                <span className={clsx('w-2 h-2 rounded-full', dot)} />
                <dt className="text-white/60">{label}</dt>
                <dd className="ml-auto font-semibold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
        </div>
      </GlassCard>

      <GlassCard>
        <h3 className={asideHead}>Als Nächstes fällig</h3>
        {upcoming.length === 0 ? (
          <p className="text-[12.5px] text-white/45 py-2">Keine Termine in Sicht.</p>
        ) : (
          <ul className="-mx-2 space-y-0.5">
            {upcoming.map(t => {
              const due = dueMeta(t.due_date);
              return (
                <li key={t.id}>
                  <button
                    onClick={() => { setEditing(t); setModalOpen(true); }}
                    className="w-full flex items-center gap-2.5 px-2 py-2 rounded-xl text-left hover:bg-white/[0.05] transition-colors"
                  >
                    <span className={clsx('w-1.5 h-1.5 rounded-full flex-shrink-0', PRIORITY_META[t.priority].dot)} />
                    <span className="text-[13px] text-white/85 truncate flex-1 min-w-0">{t.title}</span>
                    {due && (
                      <span className={clsx('text-[11px] px-2 py-0.5 rounded-full border whitespace-nowrap flex-shrink-0', due.className)}>
                        {due.label}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </GlassCard>

      {projectStats.length > 0 && (
        <GlassCard>
          <h3 className={asideHead}>Projekte</h3>
          <ul className="-mx-2 space-y-0.5">
            {projectStats.slice(0, 8).map(ps => {
              const active = projectFilter === ps.name;
              return (
                <li key={ps.name}>
                  <button
                    onClick={() => setProjectFilter(active ? '' : ps.name)}
                    className={clsx(
                      'w-full flex items-center gap-2.5 px-2 py-2 rounded-xl text-left transition-colors',
                      active ? 'bg-accent/12 text-accent-light' : 'text-white/75 hover:bg-white/[0.05]',
                    )}
                  >
                    <Folder className="w-3.5 h-3.5 flex-shrink-0 opacity-60" />
                    <span className="text-[13px] truncate flex-1 min-w-0">{ps.name}</span>
                    <span className="text-[11px] tabular-nums px-2 py-0.5 rounded-full bg-white/[0.06] text-white/60">{ps.open}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </GlassCard>
      )}

      <GlassCard>
        <h3 className={asideHead}>Offen nach Priorität</h3>
        <ul className="space-y-2.5">
          {prioStats.map(({ p, n }) => {
            const max = Math.max(1, ...prioStats.map(x => x.n));
            const active = priorityFilter === p;
            return (
              <li key={p}>
                <button
                  onClick={() => setPriorityFilter(active ? '' : p)}
                  className={clsx('w-full text-left group', active && 'text-accent-light')}
                >
                  <div className="flex items-center justify-between text-[12.5px] mb-1">
                    <span className={clsx(active ? 'text-accent-light' : 'text-white/65 group-hover:text-white/85')}>{PRIORITY_META[p].label}</span>
                    <span className="tabular-nums text-white/55">{n}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div className={clsx('h-full rounded-full transition-all duration-500', PRIORITY_META[p].dot)} style={{ width: `${(n / max) * 100}%`, opacity: n === 0 ? 0 : 0.85 }} />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </GlassCard>
    </aside>
  );

  const doneSection = (
    <div>
      <div className="flex items-center gap-2.5 mb-3 px-1">
        <button
          onClick={() => setDoneOpen(v => !v)}
          className="flex items-center gap-2.5 text-[13px] uppercase tracking-wider font-semibold text-white/70 hover:text-white transition-colors py-1"
        >
          <span className={clsx('w-2.5 h-2.5 rounded-full', STATUS_META.done.dot)} />
          Erledigt
          <span className="text-[11px] tabular-nums px-2 py-0.5 rounded-full bg-white/[0.06] text-white/60 font-normal normal-case tracking-normal">{doneTasks.length}</span>
          <ChevronDown className={clsx('w-3.5 h-3.5 text-white/50 transition-transform', doneOpen && 'rotate-180')} />
        </button>
        {doneTasks.length > 0 && doneOpen && (
          <button
            onClick={() => { if (confirm('Alle erledigten Aufgaben löschen?')) clearDoneMutation.mutate(); }}
            className="ml-auto flex items-center gap-1.5 text-[12px] text-white/50 hover:text-red-300 transition-colors py-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Aufräumen
          </button>
        )}
      </div>
      {doneOpen && (
        <GlassCard delay={0.05} padding={!rowList}>
          {rowList && doneTasks.length > 0 && <TaskListHeader />}
          {renderList(doneTasks, 'Noch nichts erledigt', group === 'status' ? 'done' : undefined)}
        </GlassCard>
      )}
    </div>
  );

  return (
    <PageTransition>
      <PageHeader
        title="Aufgaben"
        subtitle="Priorität, Fälligkeit, Projekte, Checklisten"
        icon={<ListChecks className="w-5 h-5" />}
        actions={
          <button
            onClick={() => { setEditing(null); setModalOpen(true); }}
            className="btn-primary hidden sm:flex items-center gap-1.5"
            title="Neue Aufgabe"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">Neue Aufgabe</span>
          </button>
        }
      />

      {/* Aufgaben und Zeiten sind zwei Sichten auf dieselbe Arbeit — deshalb eine
          Seite mit Umschalter statt einer zweiten im Menü. */}
      <div className="flex gap-1 p-1 rounded-xl bg-white/[0.02] border border-white/[0.05] w-fit mb-4">
        {([
          { id: 'aufgaben' as const, label: 'Aufgaben', icon: <ListChecks className="w-4 h-4" /> },
          { id: 'zeiten' as const, label: 'Zeiten', icon: <Timer className="w-4 h-4" /> },
        ]).map(b => (
          <button
            key={b.id}
            onClick={() => setSection(b.id)}
            className={clsx(
              'flex items-center gap-1.5 px-3.5 py-2.5 md:py-2 rounded-lg text-[13px] transition-colors',
              section === b.id ? 'bg-white/[0.08] text-white' : 'text-white/55 hover:text-white/75',
            )}
          >
            {b.icon}
            {b.label}
            {b.id === 'zeiten' && running && (
              <span className="w-1.5 h-1.5 rounded-full bg-accent-light animate-pulse" title="Uhr läuft" />
            )}
          </button>
        ))}
      </div>

      {section === 'zeiten' && <TimeTracking />}

      <div className={clsx('2xl:grid 2xl:grid-cols-[minmax(0,1fr)_21rem] 2xl:gap-6 2xl:items-start', section !== 'aufgaben' && 'hidden')}>
      <div className="space-y-4 min-w-0">
        {/* Kommandozentrale: erfassen, Fortschritt, Schnellfilter — eine Karte statt drei Blöcke */}
        <GlassCard>
          <div className="flex items-center gap-2">
            <input
              className="glass-input flex-1 min-w-0 h-12 text-[15px]"
              enterKeyHint="done"
              placeholder="Neue Aufgabe hinzufügen..."
              value={quick}
              onChange={e => setQuick(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); quickAdd(); } }}
            />
            <button
              onClick={quickAdd}
              disabled={!quick.trim()}
              className="btn-primary disabled:opacity-30 flex-shrink-0 flex items-center justify-center gap-1.5 px-3 sm:px-5 h-12 min-w-[48px]"
              title="Aufgabe anlegen"
              aria-label="Aufgabe anlegen"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Anlegen</span>
            </button>
          </div>
          <p className="hidden sm:flex text-[11px] text-white/45 mt-2.5 flex-wrap items-center gap-x-1.5 gap-y-1">
            Erkannt:
            {['@Projekt', '!hoch', 'heute / morgen'].map(h => (
              <code key={h} className="px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.06] text-white/60 text-[10.5px]">{h}</code>
            ))}
          </p>

          {counts.all > 0 && (
            <>
              <div className="gradient-separator my-4" />

              {/* Kennzahlen = Schnellfilter. Mobil 3×2, am Desktop eine Reihe. */}
              <div className="grid grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-2.5">
                {chips.map(chip => {
                  const active = quickFilter === chip.id;
                  const k = KPI_STYLES[chip.id];
                  const dim = chip.count === 0 && chip.id === 'overdue';
                  return (
                    <button
                      key={chip.id}
                      onClick={() => setQuickFilter(chip.id)}
                      className={clsx(
                        'text-left rounded-2xl border p-2.5 sm:p-3.5 transition-all duration-200',
                        active ? k.active : 'bg-white/[0.02] border-white/[0.06] hover:bg-white/[0.05] hover:border-white/[0.13]',
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className={clsx('w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center flex-shrink-0', k.tint)}>
                          {k.icon}
                        </span>
                        <span className={clsx('text-xl sm:text-2xl font-semibold tabular-nums leading-none', dim && 'text-white/35')}>
                          {chip.count}
                        </span>
                      </div>
                      <p className={clsx('text-[11.5px] sm:text-[12.5px] mt-2 sm:mt-3 truncate', active ? 'text-white/85' : 'text-white/55')}>
                        {chip.label}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Fortschritt — ab 2xl steht er als Ring in der Seitenspalte */}
              <div className="flex items-center gap-3 mt-4 2xl:hidden">
                <span className="text-sm font-semibold tabular-nums flex-shrink-0 w-10">{percentDone}%</span>
                <div className="h-2 flex-1 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.35)] transition-all duration-500"
                    style={{ width: `${percentDone}%` }}
                  />
                </div>
                <span className="text-[11.5px] text-white/50 tabular-nums flex-shrink-0">
                  {counts.done}/{counts.all}
                </span>
              </div>
            </>
          )}
        </GlassCard>

        {showFocusCup && (
          <FocusCup
            tasks={doingTasks}
            onStart={focusStart}
            onPause={focusPause}
            onStop={focusStop}
            busy={isBusy}
          />
        )}

        {/* Werkzeugleiste: Suche, Filter-Ausklapper, Ansicht */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50 pointer-events-none" />
              <input
                className="glass-input w-full pl-9 pr-8 h-[46px] py-0"
                placeholder="Suchen..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-white/50 hover:text-white/70"
                  aria-label="Suche leeren"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              onClick={() => setShowFilters(v => !v)}
              className={clsx(
                'flex-shrink-0 flex items-center justify-center gap-1.5 px-3 h-[46px] rounded-xl border text-sm transition-colors',
                showFilters || activeFilters > 0
                  ? 'bg-accent/12 border-accent/30 text-accent-light'
                  : 'bg-white/[0.03] border-white/[0.06] text-white/60 hover:text-white/75'
              )}
              title="Filter und Sortierung"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden sm:inline">Filter</span>
              {activeFilters > 0 && (
                <span className="text-[11px] tabular-nums w-4 h-4 rounded-full bg-accent/25 flex items-center justify-center">
                  {activeFilters}
                </span>
              )}
            </button>

            <div className="flex-shrink-0 flex gap-1 p-1 rounded-xl bg-white/[0.02] border border-white/[0.05]">
              {([
                { id: 'list' as ViewMode, icon: <LayoutList className="w-4 h-4" />, title: 'Listenansicht' },
                { id: 'board' as ViewMode, icon: <Columns3 className="w-4 h-4" />, title: 'Board-Ansicht' },
              ]).map(v => (
                <button
                  key={v.id}
                  onClick={() => changeView(v.id)}
                  title={v.title}
                  aria-label={v.title}
                  className={clsx(
                    'w-9 h-9 flex items-center justify-center rounded-lg transition-colors',
                    view === v.id ? 'bg-white/[0.08] text-white' : 'text-white/50 hover:text-white/70'
                  )}
                >
                  {v.icon}
                </button>
              ))}
            </div>
          </div>

          <AnimatePresence initial={false}>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <div className="rounded-2xl bg-white/[0.02] border border-white/[0.05] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <label className="block">
                    <span className="block text-[11px] uppercase tracking-widest text-white/50 mb-1">Projekt</span>
                    <select className="glass-input py-2 w-full" value={projectFilter} onChange={e => setProjectFilter(e.target.value)}>
                      <option value="">Alle Projekte</option>
                      {projects.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-[11px] uppercase tracking-widest text-white/50 mb-1">Priorität</span>
                    <select
                      className="glass-input py-2 w-full"
                      value={priorityFilter}
                      onChange={e => setPriorityFilter(e.target.value as '' | TaskPriority)}
                    >
                      <option value="">Jede Priorität</option>
                      {PRIORITY_ORDER.map(p => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-[11px] uppercase tracking-widest text-white/50 mb-1">Sortierung</span>
                    <select className="glass-input py-2 w-full" value={sort} onChange={e => changeSort(e.target.value as SortMode)}>
                      {(Object.keys(SORT_LABELS) as SortMode[]).map(m => (
                        <option key={m} value={m}>{SORT_LABELS[m]}</option>
                      ))}
                    </select>
                  </label>

                  <label className={clsx('block', view === 'board' && 'opacity-40')}>
                    <span className="block text-[11px] uppercase tracking-widest text-white/50 mb-1">Gruppierung</span>
                    <select
                      className="glass-input py-2 w-full"
                      value={group}
                      disabled={view === 'board'}
                      onChange={e => changeGroup(e.target.value as GroupMode)}
                    >
                      {(Object.keys(GROUP_LABELS) as GroupMode[]).map(m => (
                        <option key={m} value={m}>{GROUP_LABELS[m]}</option>
                      ))}
                    </select>
                  </label>

                  {activeFilters > 0 && (
                    <button
                      onClick={resetFilters}
                      className="sm:col-span-2 lg:col-span-4 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[12px] text-white/55 hover:text-white/80 hover:bg-white/[0.04] transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Filter zurücksetzen
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {isLoading && <p className="text-sm text-white/50 text-center py-8">Lade Aufgaben...</p>}

        {!isLoading && tasks.length === 0 && (
          <GlassCard delay={0.2}>
            <div className="py-10 text-center">
              <div className="w-14 h-14 mx-auto mb-3.5 rounded-2xl bg-accent/10 border border-accent/20 flex items-center justify-center">
                <ListChecks className="w-7 h-7 text-accent-light" />
              </div>
              <p className="text-sm text-white/70 font-medium">Noch keine Aufgaben</p>
              <p className="text-xs text-white/50 mt-1">Oben eintragen und mit Enter anlegen.</p>
            </div>
          </GlassCard>
        )}

        {!isLoading && tasks.length > 0 && filtered.length === 0 && (
          <GlassCard delay={0.2}>
            <div className="py-10 text-center">
              <div className="w-14 h-14 mx-auto mb-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.07] flex items-center justify-center">
                <Search className="w-7 h-7 text-white/45" />
              </div>
              <p className="text-sm text-white/70 font-medium">Keine Aufgabe passt zum Filter</p>
              <button
                onClick={() => { setQuickFilter('all'); setSearch(''); resetFilters(); }}
                className="text-xs text-accent-light/80 hover:text-accent-light mt-2"
              >
                Alles anzeigen
              </button>
            </div>
          </GlassCard>
        )}

        {!isLoading && filtered.length > 0 && view === 'list' && (
          <div className="space-y-5">
            {groups.map((g, i) => (
              <div key={g.key}>
                <div className="flex items-center gap-2.5 mb-3 px-1">
                  <span className={clsx('w-2.5 h-2.5 rounded-full flex-shrink-0', g.dot)} />
                  <h2 className="text-[13px] uppercase tracking-wider font-semibold text-white/80 truncate">{g.label}</h2>
                  <span className="text-[11px] tabular-nums px-2 py-0.5 rounded-full bg-white/[0.06] text-white/60 flex-shrink-0">{g.tasks.length}</span>
                  <span className="h-px flex-1 bg-gradient-to-r from-white/[0.08] to-transparent" />
                </div>
                <GlassCard delay={0.15 + i * 0.04} padding={!rowList}>
                  {rowList && g.tasks.length > 0 && <TaskListHeader />}
                  {renderList(g.tasks, g.emptyText, g.status)}
                </GlassCard>
              </div>
            ))}

            {quickFilter !== 'done' && doneSection}
            {quickFilter === 'done' && (
              <GlassCard delay={0.15} padding={!rowList}>
                {rowList && doneTasks.length > 0 && <TaskListHeader />}
                {renderList(doneTasks, 'Noch nichts erledigt', 'done')}
              </GlassCard>
            )}
          </div>
        )}

        {/* Board — am Desktop drei Spalten, mobil waagerecht durchwischbar */}
        {!isLoading && filtered.length > 0 && view === 'board' && (
          <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory scrollbar-hide -mx-4 px-4 pb-1 md:mx-0 md:px-0 md:pb-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible items-stretch">
            {BOARD_COLUMNS.map((status, i) => {
              const list = byStatus(status);
              return (
                <div key={status} className="snap-center flex-shrink-0 w-[86%] max-w-[22rem] md:w-auto md:max-w-none md:flex-shrink">
                  <GlassCard delay={0.15 + i * 0.05} className="h-full flex flex-col">
                    <span className={clsx('absolute inset-x-0 top-0 h-[3px] z-10 opacity-80', STATUS_META[status].dot)} />
                    <div className="flex items-center gap-2.5 mb-3.5 pt-1">
                      <span className={clsx('w-2.5 h-2.5 rounded-full', STATUS_META[status].dot)} />
                      <h2 className="text-[13px] uppercase tracking-wider font-semibold text-white/80">{STATUS_META[status].label}</h2>
                      <span className="text-[11px] tabular-nums px-2 py-0.5 rounded-full bg-white/[0.06] text-white/60">{list.length}</span>
                      {status === 'done' && list.length > 0 && (
                        <button
                          onClick={() => { if (confirm('Alle erledigten Aufgaben löschen?')) clearDoneMutation.mutate(); }}
                          className="ml-auto p-1.5 rounded-lg text-white/50 hover:text-red-300 hover:bg-red-500/10 transition-colors"
                          title="Erledigte aufräumen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    {/* Mindesthöhe nur am Desktop — mobil erzeugt sie leere Flächen */}
                    <div className="flex-1 md:min-h-[240px] flex flex-col">
                      {renderList(
                        list,
                        status === 'done' ? 'Noch nichts erledigt' : dragEnabled ? 'Leer — Karten hierher ziehen' : 'Leer',
                        status,
                        true,
                      )}
                    </div>
                  </GlassCard>
                </div>
              );
            })}
          </div>
        )}

        {/* Warum lässt sich nichts ziehen? In beiden Ansichten sagen, statt den
            Nutzer raten zu lassen. */}
        {isDesktop && !dragEnabled && filtered.length > 0 && (
          <p className="text-[12px] text-white/50 text-center">
            {sort !== 'manual'
              ? <>Zum Umsortieren per Drag &amp; Drop die Sortierung auf „{SORT_LABELS.manual}" stellen.</>
              : <>Drag &amp; Drop gibt es in der Board-Ansicht oder bei Gruppierung nach Status.</>}
          </p>
        )}
      </div>
      {aside}
      </div>

      {/* Neue Aufgabe am Handy: Daumen-Knopf über der Navigationsleiste */}
      {section === 'aufgaben' && !modalOpen && (
        <button
          onClick={() => { setEditing(null); setModalOpen(true); }}
          aria-label="Neue Aufgabe"
          className={clsx('md:hidden fixed right-4 z-40 w-14 h-14 rounded-full bg-accent text-white shadow-[0_8px_24px_rgba(var(--accent-rgb),0.45)] flex items-center justify-center active:scale-95 transition-all', running ? 'bottom-[calc(9.5rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(5rem+env(safe-area-inset-bottom))]')}
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      <TaskModal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); setEditing(null); setVorlage(null); }}
        task={editing ? (tasks.find(t => t.id === editing.id) ?? editing) : null}
        vorlage={vorlage}
        projects={projects}
        saving={createMutation.isPending || saveMutation.isPending}
        onSave={(input, newSubtasks) => {
          if (editing) saveMutation.mutate({ id: editing.id, input });
          else createMutation.mutate({ input, subtasks: newSubtasks });
        }}
        onAddSubtask={(taskId, title) => addSubtaskMutation.mutate({ taskId, title })}
        onToggleSubtask={toggleSubtask}
        onDeleteSubtask={subId => deleteSubtaskMutation.mutate(subId)}
      />
    </PageTransition>
  );
}
