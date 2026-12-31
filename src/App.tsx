/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  LogOut,
  Menu,
  Moon,
  Plus,
  Sun,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  ActiveView,
  HabitItem,
  ProgramMeta,
  ProjectData,
  ProjectTrack,
  ReadingItem,
  SheetConnection,
  SheetDiffSummary,
  TaskItem,
  ZoomLevel,
} from './types';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/auth';
import {
  SheetsApiError,
  createProjectSpreadsheet,
  pullProjectFromSpreadsheet,
  pushProjectToSpreadsheet,
} from './services/sheetsApi';
import {
  createCuratorialStarterTemplate,
  createEmptyProject,
} from './data/template';
import { diffDaysISO, formatDateShort, todayISO } from './utils/dates';
import {
  computeAllEffectiveDates,
  partitionTasksByReadiness,
} from './utils/schedule';
import { computeProjectDiff } from './utils/sheetsCodec';
import { SignedOutLanding } from './components/SignedOutLanding';
import { EmptyWorkspaceState } from './components/EmptyWorkspaceState';
import { GanttView } from './components/GanttView';
import { NodesView } from './components/NodesView';
import { TaskListView } from './components/TaskListView';
import { ActionListsView } from './components/ActionListsView';
import { PracticeView } from './components/PracticeView';
import { SheetsSyncView } from './components/SheetsSyncView';
import { TaskDrawer } from './components/TaskDrawer';
import { ConfirmDialog } from './components/ConfirmDialog';

const STORAGE_KEY_PROJECT = 'cuaderno_exposicion_project_v1';
const STORAGE_KEY_SHEET = 'cuaderno_exposicion_sheet_v1';
const STORAGE_KEY_LOCAL_MODE = 'cuaderno_exposicion_local_mode_v1';
const STORAGE_KEY_THEME = 'cuaderno_exposicion_theme_v1';
const STORAGE_KEY_NODE_POS = 'cuaderno_exposicion_node_pos_v1';

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: 'timeline', label: 'Cronograma' },
  { id: 'nodes', label: 'Nodos' },
  { id: 'list', label: 'Lista' },
  { id: 'action', label: 'Acción' },
  { id: 'practice', label: 'Práctica' },
  { id: 'sheets', label: 'Sheets' },
];

const TRACK_OPTIONS: Array<ProjectTrack | 'all'> = [
  'all',
  'Producción artística',
  'Programa educativo',
  'Curaduría y espacio',
  'Investigación',
  'Difusión y catálogo',
];

function loadSavedProject(): ProjectData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROJECT);
    if (!raw) return createEmptyProject();
    const parsed = JSON.parse(raw) as ProjectData;
    if (parsed && parsed.meta && Array.isArray(parsed.tasks)) {
      return {
        meta: parsed.meta,
        tasks: parsed.tasks,
        habits: Array.isArray(parsed.habits) ? parsed.habits : [],
        readings: Array.isArray(parsed.readings) ? parsed.readings : [],
      };
    }
  } catch {
    // Corrupted local cache falls back cleanly to an empty project
  }
  return createEmptyProject();
}

function loadSavedConnection(): SheetConnection | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SHEET);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SheetConnection;
    return parsed?.spreadsheetId ? parsed : null;
  } catch {
    return null;
  }
}

export default function App() {
  // Auth state (gated per workspace-integration guidelines)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [localMode, setLocalMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_LOCAL_MODE) === 'true';
    } catch {
      return false;
    }
  });
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Project state + artist undo history
  const [project, setProject] = useState<ProjectData>(() => loadSavedProject());
  const [history, setHistory] = useState<ProjectData[]>([]);
  const [connection, setConnection] = useState<SheetConnection | null>(() => loadSavedConnection());

  // Theme state (persisted dual-theme light/dark)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY_THEME) === 'dark';
    } catch {
      return false;
    }
  });

  // Persisted freeform node positions for the mouse-interactive Nodes view
  const [nodePositions, setNodePositions] = useState<Record<string, { x: number; y: number }>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_NODE_POS);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, { x: number; y: number }>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });

  // Navigation & workspace filters
  const [activeView, setActiveView] = useState<ActiveView>('timeline');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [zoom, setZoom] = useState<ZoomLevel>('year');
  const [trackFilter, setTrackFilter] = useState<ProjectTrack | 'all'>('all');
  const [quickOnly, setQuickOnly] = useState(false);

  // Task drawer
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [isNewTask, setIsNewTask] = useState(false);

  // Toast / ephemeral feedback
  const [toast, setToast] = useState<string | null>(null);

  // Sheets sync state
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [pendingDiff, setPendingDiff] = useState<{
    direction: 'pull' | 'push';
    summary: SheetDiffSummary;
    incomingData?: ProjectData;
    onConfirm: () => void;
    onCancel: () => void;
  } | null>(null);

  // Generic confirmation dialog
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    details?: string[];
    confirmLabel: string;
    tone?: 'primary' | 'danger';
    onConfirm: () => void;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Persist workspace data locally (never stores OAuth tokens)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PROJECT, JSON.stringify(project));
    } catch {
      // Ignore quota errors
    }
  }, [project]);

  useEffect(() => {
    try {
      if (connection) {
        localStorage.setItem(STORAGE_KEY_SHEET, JSON.stringify(connection));
      } else {
        localStorage.removeItem(STORAGE_KEY_SHEET);
      }
    } catch {
      // Ignore quota errors
    }
  }, [connection]);

  // Persist local mode preference so reloads stay inside the workspace
  useEffect(() => {
    try {
      if (localMode) {
        localStorage.setItem(STORAGE_KEY_LOCAL_MODE, 'true');
      } else {
        localStorage.removeItem(STORAGE_KEY_LOCAL_MODE);
      }
    } catch {
      // Ignore quota errors
    }
  }, [localMode]);

  // Apply and persist dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(STORAGE_KEY_THEME, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore quota errors
    }
  }, [darkMode]);

  // Persist dragged node canvas positions
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_NODE_POS, JSON.stringify(nodePositions));
    } catch {
      // Ignore quota errors
    }
  }, [nodePositions]);

  // Initialize Firebase auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setLocalMode(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const commitProject = useCallback((updater: (prev: ProjectData) => ProjectData) => {
    setProject((prev) => {
      const next = updater(prev);
      setHistory((h) => [...h.slice(-24), prev]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setProject(previous);
      showToast('Cambio deshecho.');
      return h.slice(0, -1);
    });
  }, [showToast]);

  // Ctrl/Cmd + Z undo shortcut when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (history.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [history.length, handleUndo]);

  const handleSignIn = async (forceConsent = false) => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setSyncError(null);
    try {
      const result = await googleSignIn(forceConsent);
      setUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);
      setLocalMode(false);
      showToast(`Sesión conectada como ${result.user.email || 'Google'}.`);
    } catch {
      setAuthNotice(
        'No se pudo completar el inicio de sesión con Google. Permite las ventanas emergentes e inténtalo de nuevo.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setLocalMode(false);
    setNeedsAuth(true);
  };

  const handleSheetsError = (err: unknown) => {
    if (err instanceof SheetsApiError) {
      if (err.status === 401) {
        clearAccessToken();
        setAccessToken(null);
      }
      setSyncError(err.message);
    } else if (err instanceof Error) {
      setSyncError(err.message);
    } else {
      setSyncError('Ocurrió un error al comunicarse con Google Sheets.');
    }
  };

  // Task operations
  const openNewTask = () => {
    const today = todayISO();
    setIsNewTask(true);
    setEditingTask({
      id: `t-${Date.now()}`,
      title: '',
      description: '',
      track: trackFilter === 'all' ? 'Producción artística' : trackFilter,
      level: zoom === 'year' ? 'fase' : zoom === 'quarter' ? 'objetivo' : 'tarea',
      parentId: null,
      startDate: today,
      endDate: today,
      effortHours: 3,
      simplicity: 2,
      status: 'pendiente',
      dependsOn: [],
      educationalLink: '',
      locationOrVenue: '',
      notes: '',
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveTask = (task: TaskItem) => {
    commitProject((prev) => {
      const exists = prev.tasks.some((t) => t.id === task.id);
      return {
        ...prev,
        tasks: exists
          ? prev.tasks.map((t) => (t.id === task.id ? task : t))
          : [...prev.tasks, task],
      };
    });
    setEditingTask(null);
    showToast(isNewTask ? 'Actividad agregada.' : 'Cambios guardados.');
  };

  const handleDeleteTask = (task: TaskItem) => {
    setConfirmState({
      open: true,
      title: 'Eliminar actividad',
      description: `¿Deseas eliminar "${task.title}"? También se quitará como dependencia de otras tareas.`,
      confirmLabel: 'Eliminar',
      tone: 'danger',
      onConfirm: () => {
        commitProject((prev) => ({
          ...prev,
          tasks: prev.tasks
            .filter((t) => t.id !== task.id)
            .map((t) => ({
              ...t,
              dependsOn: t.dependsOn.filter((id) => id !== task.id),
            })),
        }));
        setEditingTask(null);
        setConfirmState(null);
        showToast('Actividad eliminada.');
      },
    });
  };

  const handleShiftTaskDates = (taskId: string, deltaDays: number) => {
    commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const shift = (iso: string) => {
          const [y, m, d] = iso.split('-').map(Number);
          const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
          return dt.toISOString().slice(0, 10);
        };
        return {
          ...t,
          startDate: shift(t.startDate),
          endDate: shift(t.endDate),
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
    showToast(`Fechas movidas ${deltaDays > 0 ? `+${deltaDays}` : deltaDays} días.`);
  };

  const handleUpdateStatus = (taskId: string, status: TaskItem['status']) => {
    const before = partitionTasksByReadiness(project.tasks).ready.length;
    const nextTasks = project.tasks.map((t) =>
      t.id === taskId ? { ...t, status, updatedAt: new Date().toISOString() } : t
    );
    const after = partitionTasksByReadiness(nextTasks).ready.length;
    commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, status, updatedAt: new Date().toISOString() } : t
      ),
    }));
    if (status === 'completada' && after > before - 1) {
      const unlocked = Math.max(0, after - (before - 1));
      showToast(
        unlocked > 0
          ? `Completada · Se desbloqueó ${unlocked} nueva tarea en "Ya puedo hacer".`
          : 'Tarea completada.'
      );
    }
  };

  const handleAddDependency = (sourceId: string, targetId: string) => {
    commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== targetId) return t;
        if (t.dependsOn.includes(sourceId)) return t;
        return {
          ...t,
          dependsOn: [...t.dependsOn, sourceId],
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
    showToast('Dependencia conectada.');
  };

  const handleRemoveDependency = (sourceId: string, targetId: string) => {
    commitProject((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => {
        if (t.id !== targetId) return t;
        return {
          ...t,
          dependsOn: t.dependsOn.filter((id) => id !== sourceId),
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
    showToast('Conexión eliminada.');
  };

  const handleMoveNode = useCallback((taskId: string, x: number, y: number) => {
    setNodePositions((prev) => ({
      ...prev,
      [taskId]: { x, y },
    }));
  }, []);

  const handleResetNodePositions = useCallback(() => {
    setNodePositions({});
    showToast('Nodos reordenados automáticamente.');
  }, [showToast]);

  // Habits & Readings handlers
  const handleToggleHabitDate = (habitId: string, dateISO: string) => {
    commitProject((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => {
        if (h.id !== habitId) return h;
        const exists = h.completedDates.includes(dateISO);
        return {
          ...h,
          completedDates: exists
            ? h.completedDates.filter((d) => d !== dateISO)
            : [...h.completedDates, dateISO].sort(),
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  const handleAddHabit = (habit: HabitItem) => {
    commitProject((prev) => ({ ...prev, habits: [...prev.habits, habit] }));
    showToast('Hábito añadido.');
  };

  const handleDeleteHabit = (habit: HabitItem) => {
    setConfirmState({
      open: true,
      title: 'Eliminar hábito',
      description: `¿Deseas eliminar el hábito "${habit.title}" y su registro de fechas?`,
      confirmLabel: 'Eliminar',
      tone: 'danger',
      onConfirm: () => {
        commitProject((prev) => ({
          ...prev,
          habits: prev.habits.filter((h) => h.id !== habit.id),
        }));
        setConfirmState(null);
        showToast('Hábito eliminado.');
      },
    });
  };

  const handleAddReading = (reading: ReadingItem) => {
    commitProject((prev) => ({ ...prev, readings: [...prev.readings, reading] }));
    showToast('Lectura agregada.');
  };

  const handleUpdateReading = (reading: ReadingItem) => {
    commitProject((prev) => ({
      ...prev,
      readings: prev.readings.map((r) => (r.id === reading.id ? reading : r)),
    }));
  };

  const handleDeleteReading = (reading: ReadingItem) => {
    setConfirmState({
      open: true,
      title: 'Eliminar lectura',
      description: `¿Deseas quitar "${reading.title}" de tu lista de lecturas?`,
      confirmLabel: 'Eliminar',
      tone: 'danger',
      onConfirm: () => {
        commitProject((prev) => ({
          ...prev,
          readings: prev.readings.filter((r) => r.id !== reading.id),
        }));
        setConfirmState(null);
        showToast('Lectura eliminada.');
      },
    });
  };

  const handleLoadStarterTemplate = () => {
    const apply = () => {
      commitProject(() => createCuratorialStarterTemplate());
      setConfirmState(null);
      showToast('Plantilla curatorial cargada.');
    };
    if (project.tasks.length > 0 || project.habits.length > 0 || project.readings.length > 0) {
      setConfirmState({
        open: true,
        title: 'Reemplazar con plantilla curatorial',
        description:
          'Esto sustituirá tus tareas, hábitos y lecturas actuales por una estructura de ejemplo editable de 12 meses. Podrás deshacer este cambio con Deshacer.',
        confirmLabel: 'Cargar plantilla',
        onConfirm: apply,
      });
    } else {
      apply();
    }
  };

  // Google Sheets actions (all mutating operations require explicit confirmation!)
  const handleCreateSheet = (title: string) => {
    if (!accessToken) {
      setSyncError('Inicia sesión con Google primero para crear la hoja.');
      return;
    }
    setConfirmState({
      open: true,
      title: 'Crear nueva hoja en Google Sheets',
      description: `Se creará una hoja de cálculo llamada "${title.trim() || 'Cuaderno de Exposición'}" con las pestañas Tareas, Habitos, Lecturas y Programa.`,
      details: [
        `Tareas: ${project.tasks.length} filas`,
        `Hábitos: ${project.habits.length} filas`,
        `Lecturas: ${project.readings.length} filas`,
      ],
      confirmLabel: 'Crear hoja',
      onConfirm: async () => {
        setConfirmState(null);
        setSyncBusy(true);
        setSyncError(null);
        setSyncNotice(null);
        try {
          const conn = await createProjectSpreadsheet(title, project, accessToken);
          setConnection(conn);
          setSyncNotice(`Hoja "${conn.spreadsheetTitle}" creada y vinculada correctamente.`);
        } catch (err) {
          handleSheetsError(err);
        } finally {
          setSyncBusy(false);
        }
      },
    });
  };

  const handleLinkSheet = async (spreadsheetId: string) => {
    if (!accessToken) {
      setSyncError('Inicia sesión con Google primero para vincular una hoja.');
      return;
    }
    setSyncBusy(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      const { data, connection: conn } = await pullProjectFromSpreadsheet(
        spreadsheetId,
        project.meta,
        accessToken
      );
      setConnection(conn);
      const summary = computeProjectDiff(project, data);
      setPendingDiff({
        direction: 'pull',
        summary,
        incomingData: data,
        onConfirm: () => {
          commitProject(() => data);
          setPendingDiff(null);
          setSyncNotice(`Cambios importados desde "${conn.spreadsheetTitle}".`);
        },
        onCancel: () => setPendingDiff(null),
      });
      setSyncNotice(
        `Hoja "${conn.spreadsheetTitle}" vinculada. Revisa el resumen antes de importar o enviar datos.`
      );
    } catch (err) {
      handleSheetsError(err);
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePreviewPull = async () => {
    if (!connection || !accessToken) return;
    setSyncBusy(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      const { data, connection: refreshed } = await pullProjectFromSpreadsheet(
        connection.spreadsheetId,
        project.meta,
        accessToken
      );
      setConnection(refreshed);
      const summary = computeProjectDiff(project, data);
      setPendingDiff({
        direction: 'pull',
        summary,
        incomingData: data,
        onConfirm: () => {
          commitProject(() => data);
          setPendingDiff(null);
          setSyncNotice('App actualizada con los últimos cambios de Google Sheets.');
        },
        onCancel: () => setPendingDiff(null),
      });
    } catch (err) {
      handleSheetsError(err);
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePreviewPush = async () => {
    if (!connection || !accessToken) return;
    setSyncBusy(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      const { data: remoteData } = await pullProjectFromSpreadsheet(
        connection.spreadsheetId,
        project.meta,
        accessToken
      );
      const summary = computeProjectDiff(remoteData, project);
      setPendingDiff({
        direction: 'push',
        summary,
        onConfirm: async () => {
          setSyncBusy(true);
          setSyncError(null);
          try {
            const conn = await pushProjectToSpreadsheet(
              connection.spreadsheetId,
              project,
              accessToken
            );
            setConnection(conn);
            setPendingDiff(null);
            setSyncNotice(`Cambios escritos en "${conn.spreadsheetTitle}".`);
          } catch (err) {
            handleSheetsError(err);
          } finally {
            setSyncBusy(false);
          }
        },
        onCancel: () => setPendingDiff(null),
      });
    } catch (err) {
      handleSheetsError(err);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDisconnectSheet = () => {
    setConfirmState({
      open: true,
      title: 'Desvincular Google Sheet',
      description:
        'La hoja no se borrará de tu Google Drive. Solo dejará de estar conectada a este cuaderno hasta que vuelvas a vincularla.',
      confirmLabel: 'Desvincular',
      onConfirm: () => {
        setConnection(null);
        setPendingDiff(null);
        setConfirmState(null);
        setSyncNotice('Hoja desvinculada.');
      },
    });
  };

  const handleUpdateMeta = (nextMeta: ProgramMeta) => {
    commitProject((prev) => ({ ...prev, meta: nextMeta }));
    showToast('Datos del programa actualizados.');
  };

  // Computed metrics
  const effectiveDatesMap = useMemo(
    () => computeAllEffectiveDates(project.tasks, project.meta),
    [project.tasks, project.meta]
  );

  const readiness = useMemo(
    () => partitionTasksByReadiness(project.tasks),
    [project.tasks]
  );

  const daysUntilExpo = useMemo(
    () => diffDaysISO(todayISO(), project.meta.exhibitionDate),
    [project.meta.exhibitionDate]
  );

  const toggleStudentSyndrome = () => {
    commitProject((prev) => ({
      ...prev,
      meta: {
        ...prev.meta,
        studentSyndromeActive: !prev.meta.studentSyndromeActive,
        studentSyndromeAnchorDate: prev.meta.studentSyndromeAnchorDate || todayISO(),
      },
    }));
  };

  const setStudentSyndromeFactor = (factor: number) => {
    commitProject((prev) => ({
      ...prev,
      meta: {
        ...prev.meta,
        studentSyndromeFactor: factor,
      },
    }));
  };

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F3] dark:bg-[#0F1114]">
        <div className="text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#1D3E78] border-t-transparent dark:border-[#5E93F0] dark:border-t-transparent" />
          <p className="mt-3 text-xs text-[#62625C] dark:text-[#9B9E96]">Verificando sesión…</p>
        </div>
      </div>
    );
  }

  if (needsAuth && !localMode) {
    return (
      <SignedOutLanding
        onSignIn={() => handleSignIn(false)}
        onContinueLocal={() => {
          setLocalMode(true);
          setActiveView('timeline');
        }}
        isSigningIn={isSigningIn}
        notice={authNotice}
      />
    );
  }

  const isEmptyProject = project.tasks.length === 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F5F3] text-[#141413] dark:bg-[#0F1114] dark:text-[#F0F0EC]">
      {/* Top Bar Contract: 1-line brand wordmark — 6 nav links — 1 primary action */}
      <header className="sticky top-0 z-30 border-b border-[#E4E4E0] bg-white dark:border-[#2A2F36] dark:bg-[#171A1F]">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-8 px-5 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveView('timeline')}
            className="font-serif text-lg font-semibold tracking-tight text-[#141413] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#1D3E78] dark:text-[#F0F0EC]"
          >
            Cuaderno de Exposición
          </button>

          <nav
            className="hidden items-center gap-6 md:flex"
            aria-label="Vistas principales"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#1D3E78] ${
                    active
                      ? 'border-[#1D3E78] text-[#141413] dark:border-[#5E93F0] dark:text-[#F0F0EC]'
                      : 'border-transparent text-[#62625C] hover:text-[#141413] dark:text-[#9B9E96] dark:hover:text-[#F0F0EC]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openNewTask}
              className="hidden items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-[#1D3E78] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#16305E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D3E78] sm:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nueva tarea</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={mobileMenuOpen}
              className="rounded-md p-2 text-[#141413] hover:bg-[#F5F5F3] dark:text-[#F0F0EC] dark:hover:bg-[#1E232B] md:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <nav
            className="border-t border-[#E4E4E0] bg-white px-5 py-3 dark:border-[#2A2F36] dark:bg-[#171A1F] md:hidden"
            aria-label="Navegación móvil"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveView(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`rounded-md px-3 py-2 text-left text-sm font-medium ${
                    activeView === item.id
                      ? 'bg-[#EEF2F8] text-[#1D3E78] dark:bg-[#1E2A3D] dark:text-[#8AB4F8]'
                      : 'text-[#464642] hover:bg-[#F5F5F3] dark:text-[#C8C8C0] dark:hover:bg-[#1E232B]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openNewTask();
                }}
                className="mt-2 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#1D3E78] px-4 py-2 text-sm font-medium text-white"
              >
                <Plus className="h-4 w-4" />
                <span>Nueva tarea</span>
              </button>
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-[1380px] flex-1 flex-col gap-6 px-5 py-6 lg:px-8">
        {/* Project Header & Curatorial Metrics (clean unboxed metadata) */}
        <section className="flex flex-col justify-between gap-4 border-b border-[#E4E4E0] pb-5 dark:border-[#2A2F36] lg:flex-row lg:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#62625C] dark:text-[#9B9E96]">
              <span>
                {project.meta.educationalInstitution || 'Programa educativo sin especificar'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Inauguración {formatDateShort(project.meta.exhibitionDate)} (
                {daysUntilExpo >= 0 ? `en ${daysUntilExpo} días` : `hace ${Math.abs(daysUntilExpo)} días`})
              </span>
            </div>
            <h1 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F0F0EC] sm:text-3xl">
              {project.meta.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#464642] dark:text-[#C8C8C0] tabular-nums">
              <span>
                <strong className="font-semibold text-[#165B3F] dark:text-[#68C296]">{readiness.ready.length}</strong>{' '}
                listas hoy
              </span>
              <span aria-hidden="true" className="text-[#CFCFC8] dark:text-[#3A414A]">·</span>
              <span>
                <strong className="font-semibold text-[#141413] dark:text-[#F0F0EC]">{readiness.inProgress.length}</strong>{' '}
                en curso
              </span>
              <span aria-hidden="true" className="text-[#CFCFC8] dark:text-[#3A414A]">·</span>
              <span>
                <strong className="font-semibold text-[#62625C] dark:text-[#9B9E96]">{readiness.waiting.length}</strong>{' '}
                en espera
              </span>
              <span aria-hidden="true" className="text-[#CFCFC8] dark:text-[#3A414A]">·</span>
              <span>
                <strong className="font-semibold text-[#141413] dark:text-[#F0F0EC]">{readiness.completed.length}</strong>/
                {project.tasks.length} completadas
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label={darkMode ? 'Activar modo claro' : 'Activar modo oscuro'}
              aria-pressed={darkMode}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1 text-[#464642] transition-colors hover:bg-[#F5F5F3] hover:text-[#141413] dark:border-[#2A2F36] dark:bg-[#171A1F] dark:text-[#C8C8C0] dark:hover:bg-[#1E232B] dark:hover:text-[#F0F0EC]"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5 text-[#E6A94F]" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? 'Modo claro' : 'Modo oscuro'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('sheets')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#464642] transition-colors hover:text-[#1D3E78] dark:text-[#C8C8C0] dark:hover:text-[#8AB4F8]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#165B3F] dark:text-[#68C296]" />
              <span>
                {connection
                  ? `Sheets: ${connection.spreadsheetTitle}`
                  : accessToken
                  ? 'Sin hoja vinculada'
                  : user
                  ? 'Sheets pendiente de reactivar'
                  : 'Modo local (sin Sheets)'}
              </span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 whitespace-nowrap text-[#62625C] hover:text-[#9E2A2B] dark:text-[#9B9E96] dark:hover:text-[#F07178]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Salir</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSignIn(false)}
                className="whitespace-nowrap font-medium text-[#1D3E78] hover:underline dark:text-[#8AB4F8]"
              >
                Conectar Google
              </button>
            )}
          </div>
        </section>

        {/* Workspace Controls Toolbar: Student Syndrome switch, Zoom levels, Quick Filter, Undo */}
        {(activeView === 'timeline' ||
          activeView === 'nodes' ||
          activeView === 'list' ||
          activeView === 'action') && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E4E4E0] bg-white px-4 py-3 dark:border-[#2A2F36] dark:bg-[#171A1F]">
            <div className="flex flex-wrap items-center gap-3">
              {/* Student Syndrome Switch */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={project.meta.studentSyndromeActive}
                  onClick={toggleStudentSyndrome}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#1D3E78] ${
                    project.meta.studentSyndromeActive
                      ? 'border-[#9C5B08] bg-[#FBF4E8] text-[#9C5B08] dark:border-[#E6A94F]/70 dark:bg-[#332714] dark:text-[#F0C173]'
                      : 'border-[#E4E4E0] bg-white text-[#141413] hover:bg-[#F5F5F3] dark:border-[#2A2F36] dark:bg-[#1C2026] dark:text-[#F0F0EC] dark:hover:bg-[#262B33]'
                  }`}
                >
                  <span
                    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                      project.meta.studentSyndromeActive
                        ? 'bg-[#9C5B08] dark:bg-[#D18E2F]'
                        : 'bg-[#CFCFC8] dark:bg-[#3A414A]'
                    }`}
                    aria-hidden="true"
                  >
                    <span
                      className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                        project.meta.studentSyndromeActive ? 'translate-x-3.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                  <span>Síndrome del estudiante</span>
                </button>

                {project.meta.studentSyndromeActive && (
                  <select
                    aria-label="Factor de compresión de fechas"
                    value={project.meta.studentSyndromeFactor}
                    onChange={(e) => setStudentSyndromeFactor(Number(e.target.value))}
                    className="rounded-md border border-[#9C5B08]/40 bg-[#FBF4E8] px-2.5 py-1.5 font-mono text-[11px] text-[#9C5B08] focus:outline-none dark:border-[#E6A94F]/50 dark:bg-[#332714] dark:text-[#F0C173]"
                  >
                    <option value={0.5}>50% (a la mitad)</option>
                    <option value={0.65}>65% (margen medio)</option>
                    <option value={0.75}>75% (margen leve)</option>
                  </select>
                )}
              </div>

              {/* Quick Resolution Filter */}
              <button
                type="button"
                aria-pressed={quickOnly}
                onClick={() => setQuickOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#165B3F] ${
                  quickOnly
                    ? 'border-[#165B3F] bg-[#EDF4F0] text-[#165B3F] dark:border-[#68C296]/70 dark:bg-[#152B22] dark:text-[#86D7AE]'
                    : 'border-[#E4E4E0] bg-white text-[#464642] hover:bg-[#F5F5F3] dark:border-[#2A2F36] dark:bg-[#1C2026] dark:text-[#C8C8C0] dark:hover:bg-[#262B33]'
                }`}
              >
                <Zap className="h-3.5 w-3.5" />
                <span>Resolución más rápida</span>
              </button>

              {/* Track Filter */}
              <select
                aria-label="Filtrar por eje del proyecto"
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value as ProjectTrack | 'all')}
                className="rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1.5 text-xs text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              >
                {TRACK_OPTIONS.map((tr) => (
                  <option key={tr} value={tr}>
                    {tr === 'all' ? 'Todos los ejes' : tr}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeView === 'timeline' && (
                <div
                  className="inline-flex rounded-md border border-[#E4E4E0] bg-[#F5F5F3] p-0.5 dark:border-[#2A2F36] dark:bg-[#0F1114]"
                  role="group"
                  aria-label="Nivel de zoom del cronograma"
                >
                  {(
                    [
                      ['year', 'Año'],
                      ['quarter', 'Trimestre'],
                      ['month', 'Mes'],
                      ['week', 'Semana'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setZoom(id)}
                      aria-pressed={zoom === id}
                      className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        zoom === id
                          ? 'bg-white text-[#141413] shadow-xs dark:bg-[#1C2026] dark:text-[#F0F0EC]'
                          : 'text-[#62625C] hover:text-[#141413] dark:text-[#9B9E96] dark:hover:text-[#F0F0EC]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {history.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndo}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[#E4E4E0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#464642] hover:bg-[#F5F5F3] dark:border-[#2A2F36] dark:bg-[#1C2026] dark:text-[#C8C8C0] dark:hover:bg-[#262B33]"
                  title="Deshacer último cambio (Ctrl+Z)"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>Deshacer</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active View */}
        {activeView === 'sheets' ? (
          <SheetsSyncView
            project={project}
            connection={connection}
            hasGoogleToken={Boolean(accessToken)}
            userEmail={user?.email || null}
            syncBusy={syncBusy}
            syncError={syncError}
            syncNotice={syncNotice}
            pendingDiff={pendingDiff}
            onSignIn={() => handleSignIn(true)}
            onCreateSheet={handleCreateSheet}
            onLinkSheet={handleLinkSheet}
            onPreviewPull={handlePreviewPull}
            onPreviewPush={handlePreviewPush}
            onDisconnectSheet={handleDisconnectSheet}
            onUpdateMeta={handleUpdateMeta}
          />
        ) : activeView === 'practice' ? (
          <PracticeView
            habits={project.habits}
            readings={project.readings}
            tasks={project.tasks}
            onToggleHabitDate={handleToggleHabitDate}
            onAddHabit={handleAddHabit}
            onDeleteHabit={handleDeleteHabit}
            onAddReading={handleAddReading}
            onUpdateReading={handleUpdateReading}
            onDeleteReading={handleDeleteReading}
          />
        ) : isEmptyProject ? (
          <EmptyWorkspaceState
            onCreateTask={openNewTask}
            onLoadTemplate={handleLoadStarterTemplate}
            onGoToSheets={() => setActiveView('sheets')}
          />
        ) : activeView === 'timeline' ? (
          <GanttView
            meta={project.meta}
            tasks={project.tasks}
            allTasks={project.tasks}
            effectiveDatesMap={effectiveDatesMap}
            zoom={zoom}
            quickOnly={quickOnly}
            trackFilter={trackFilter}
            onSelectTask={(t) => {
              setIsNewTask(false);
              setEditingTask(t);
            }}
            onShiftTaskDates={handleShiftTaskDates}
            onCreateTask={openNewTask}
          />
        ) : activeView === 'nodes' ? (
          <NodesView
            tasks={project.tasks}
            effectiveDatesMap={effectiveDatesMap}
            quickOnly={quickOnly}
            trackFilter={trackFilter}
            darkMode={darkMode}
            nodePositions={nodePositions}
            onMoveNode={handleMoveNode}
            onResetPositions={handleResetNodePositions}
            onSelectTask={(t) => {
              setIsNewTask(false);
              setEditingTask(t);
            }}
            onDeleteTask={handleDeleteTask}
            onAddDependency={handleAddDependency}
            onRemoveDependency={handleRemoveDependency}
            onCreateTask={openNewTask}
          />
        ) : activeView === 'list' ? (
          <TaskListView
            tasks={project.tasks}
            effectiveDatesMap={effectiveDatesMap}
            quickOnly={quickOnly}
            trackFilter={trackFilter}
            studentSyndromeActive={project.meta.studentSyndromeActive}
            onSelectTask={(t) => {
              setIsNewTask(false);
              setEditingTask(t);
            }}
            onUpdateStatus={handleUpdateStatus}
            onDeleteTask={handleDeleteTask}
            onCreateTask={openNewTask}
          />
        ) : (
          <ActionListsView
            tasks={project.tasks}
            effectiveDatesMap={effectiveDatesMap}
            quickOnly={quickOnly}
            trackFilter={trackFilter}
            studentSyndromeActive={project.meta.studentSyndromeActive}
            onSelectTask={(t) => {
              setIsNewTask(false);
              setEditingTask(t);
            }}
            onUpdateStatus={handleUpdateStatus}
            onCreateTask={openNewTask}
          />
        )}
      </main>

      <footer className="mt-8 border-t border-[#E4E4E0] bg-white dark:border-[#2A2F36] dark:bg-[#171A1F]">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs text-[#62625C] dark:text-[#9B9E96] lg:px-8">
          <span>Cuaderno de Exposición · Planificación artística y educativa</span>
          <button
            type="button"
            onClick={handleLoadStarterTemplate}
            className="text-[#1D3E78] hover:underline dark:text-[#8AB4F8]"
          >
            Cargar plantilla curatorial de ejemplo
          </button>
        </div>
      </footer>

      {/* Task Slide-Over Editor */}
      <TaskDrawer
        task={editingTask}
        isNew={isNewTask}
        allTasks={project.tasks}
        effectiveDates={editingTask ? effectiveDatesMap[editingTask.id] || null : null}
        studentSyndromeActive={project.meta.studentSyndromeActive}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
        onClose={() => setEditingTask(null)}
      />

      {/* Explicit Confirmation Modal */}
      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          details={confirmState.details}
          confirmLabel={confirmState.confirmLabel}
          tone={confirmState.tone}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {/* Quiet Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 rounded-md border border-[#141413]/15 bg-[#141413] px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:border-[#2A2F36] dark:bg-[#F0F0EC] dark:text-[#0F1114]"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
