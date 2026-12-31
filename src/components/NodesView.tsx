import { useMemo, useState } from 'react';
import { ZoomIn, ZoomOut, Link2, Route, RotateCcw, Plus } from 'lucide-react';
import type { EffectiveTaskDates, ProjectTrack, TaskItem } from '../types';
import { formatDateShort } from '../utils/dates';
import {
  computeCriticalPath,
  computeNodeLayout,
  scoreQuickResolution,
  wouldCreateCycle,
} from '../utils/schedule';

interface NodesViewProps {
  tasks: TaskItem[];
  effectiveDatesMap: Record<string, EffectiveTaskDates>;
  quickOnly: boolean;
  trackFilter: ProjectTrack | 'all';
  onSelectTask: (task: TaskItem) => void;
  onAddDependency: (sourceId: string, targetId: string) => void;
  onCreateTask: () => void;
}

const TRACK_ACCENT: Record<ProjectTrack, string> = {
  'Producción artística': '#1D3E78',
  'Programa educativo': '#165B3F',
  'Curaduría y espacio': '#464642',
  Investigación: '#5B4A78',
  'Difusión y catálogo': '#9C5B08',
};

const STATUS_LABEL: Record<TaskItem['status'], string> = {
  pendiente: 'Pendiente',
  en_curso: 'En curso',
  bloqueada: 'En pausa',
  completada: 'Completada',
};

export function NodesView({
  tasks,
  effectiveDatesMap,
  quickOnly,
  trackFilter,
  onSelectTask,
  onAddDependency,
  onCreateTask,
}: NodesViewProps) {
  const [scale, setScale] = useState(0.78);
  const [showCritical, setShowCritical] = useState(true);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [connectNotice, setConnectNotice] = useState<string | null>(null);

  const filteredTasks = useMemo(() => {
    if (trackFilter === 'all') return tasks;
    return tasks.filter((t) => t.track === trackFilter);
  }, [tasks, trackFilter]);

  const layout = useMemo(() => computeNodeLayout(filteredTasks), [filteredTasks]);
  const criticalPath = useMemo(() => computeCriticalPath(filteredTasks), [filteredTasks]);

  const edges = useMemo(() => {
    const list: Array<{ from: string; to: string; isCritical: boolean }> = [];
    for (const task of filteredTasks) {
      for (const depId of task.dependsOn) {
        if (layout.positions[depId] && layout.positions[task.id]) {
          list.push({
            from: depId,
            to: task.id,
            isCritical: criticalPath.has(depId) && criticalPath.has(task.id),
          });
        }
      }
    }
    return list;
  }, [filteredTasks, layout.positions, criticalPath]);

  const handleNodeClick = (task: TaskItem) => {
    if (connectSourceId) {
      if (connectSourceId === task.id) {
        setConnectSourceId(null);
        setConnectNotice(null);
        return;
      }
      if (wouldCreateCycle(tasks, connectSourceId, task.id)) {
        setConnectNotice('No se puede conectar: crearía un ciclo circular.');
        return;
      }
      onAddDependency(connectSourceId, task.id);
      setConnectSourceId(null);
      setConnectNotice('Dependencia añadida en el mapa.');
      return;
    }
    onSelectTask(task);
  };

  return (
    <section className="rounded-lg border border-[#E4E4E0] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E0] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#62625C]">
          <span className="font-medium text-[#141413]">Mapa de dependencias y flujo</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{filteredTasks.length} nodos</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">{edges.length} conexiones</span>
          {connectSourceId && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#1D3E78]">
                Elige la tarea destino que depende de este nodo
              </span>
            </>
          )}
          {connectNotice && !connectSourceId && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#165B3F]">{connectNotice}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCritical((v) => !v)}
            aria-pressed={showCritical}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
              showCritical
                ? 'border-[#1D3E78] bg-[#EEF2F8] text-[#1D3E78]'
                : 'border-[#E4E4E0] bg-white text-[#464642] hover:bg-[#F5F5F3]'
            }`}
          >
            <Route className="h-3.5 w-3.5" />
            <span>Ruta crítica</span>
          </button>

          {connectSourceId && (
            <button
              type="button"
              onClick={() => {
                setConnectSourceId(null);
                setConnectNotice(null);
              }}
              className="whitespace-nowrap rounded-md border border-[#9E2A2B]/40 bg-[#FAEEEE] px-2.5 py-1 text-xs font-medium text-[#9E2A2B]"
            >
              Cancelar enlace
            </button>
          )}

          <div className="flex items-center overflow-hidden rounded-md border border-[#E4E4E0]">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.12).toFixed(2))))}
              aria-label="Alejar mapa de nodos"
              className="p-1.5 text-[#464642] hover:bg-[#F5F5F3]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="border-x border-[#E4E4E0] px-2 font-mono text-[11px] text-[#464642] tabular-nums">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(1.4, Number((s + 0.12).toFixed(2))))}
              aria-label="Acercar mapa de nodos"
              className="p-1.5 text-[#464642] hover:bg-[#F5F5F3]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setScale(0.78)}
              aria-label="Restablecer zoom"
              className="border-l border-[#E4E4E0] p-1.5 text-[#464642] hover:bg-[#F5F5F3]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {filteredTasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <p className="text-sm font-medium text-[#141413]">Aún no hay nodos para mostrar.</p>
          <button
            type="button"
            onClick={onCreateTask}
            className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[#1D3E78] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#16305E]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Crear tarea</span>
          </button>
        </div>
      ) : (
        <div className="studio-scroll relative max-h-[600px] overflow-auto bg-[#FAFAFA]">
          <div
            style={{
              width: layout.canvasWidth * scale,
              height: layout.canvasHeight * scale,
            }}
            className="relative"
          >
            <div
              style={{
                width: layout.canvasWidth,
                height: layout.canvasHeight,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
              className="relative"
            >
              {/* Dependency edges */}
              <svg
                width={layout.canvasWidth}
                height={layout.canvasHeight}
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="arrow-default"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,1 L7,4 L0,7 Z" fill="#A6A69E" />
                  </marker>
                  <marker
                    id="arrow-critical"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,1 L7,4 L0,7 Z" fill="#1D3E78" />
                  </marker>
                </defs>
                {edges.map((edge) => {
                  const p1 = layout.positions[edge.from];
                  const p2 = layout.positions[edge.to];
                  const x1 = p1.x + p1.width;
                  const y1 = p1.y + p1.height / 2;
                  const x2 = p2.x;
                  const y2 = p2.y + p2.height / 2;
                  const dx = Math.max(36, (x2 - x1) * 0.5);
                  const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                  const highlight = showCritical && edge.isCritical;
                  return (
                    <path
                      key={`${edge.from}->${edge.to}`}
                      d={d}
                      fill="none"
                      stroke={highlight ? '#1D3E78' : '#BDBDB5'}
                      strokeWidth={highlight ? 2.2 : 1.4}
                      strokeOpacity={quickOnly ? 0.35 : 0.9}
                      markerEnd={highlight ? 'url(#arrow-critical)' : 'url(#arrow-default)'}
                    />
                  );
                })}
              </svg>

              {/* Node cards */}
              {filteredTasks.map((task) => {
                const pos = layout.positions[task.id];
                const eff = effectiveDatesMap[task.id];
                const quickInfo = scoreQuickResolution(task, tasks);
                const isCrit = showCritical && criticalPath.has(task.id);
                const dimmed = quickOnly && !quickInfo.isQuickCandidate;
                const isConnectSrc = connectSourceId === task.id;

                return (
                  <div
                    key={task.id}
                    style={{
                      left: pos.x,
                      top: pos.y,
                      width: pos.width,
                      height: pos.height,
                    }}
                    className={`absolute flex flex-col justify-between rounded-md border bg-white p-3 transition-opacity ${
                      dimmed ? 'opacity-30' : 'opacity-100'
                    } ${
                      isConnectSrc
                        ? 'border-[#1D3E78] ring-2 ring-[#1D3E78]/30'
                        : isCrit
                        ? 'border-[#1D3E78]/70 shadow-sm'
                        : 'border-[#E4E4E0]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleNodeClick(task)}
                        className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-[#1D3E78]"
                      >
                        <div className="flex items-center gap-1.5 text-[10px] font-medium text-[#62625C]">
                          <span
                            className="h-2 w-2 shrink-0 rounded-[2px]"
                            style={{ backgroundColor: TRACK_ACCENT[task.track] }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{task.track}</span>
                          <span aria-hidden="true">·</span>
                          <span>{task.level}</span>
                        </div>
                        <p
                          className={`mt-1 line-clamp-2 text-xs leading-snug font-semibold text-[#141413] ${
                            task.status === 'completada' ? 'line-through opacity-60' : ''
                          }`}
                        >
                          {task.title}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConnectNotice(null);
                          setConnectSourceId(isConnectSrc ? null : task.id);
                        }}
                        aria-label={`Conectar "${task.title}" como requisito de otra tarea`}
                        title="Conectar como requisito"
                        className={`shrink-0 rounded p-1 transition-colors ${
                          isConnectSrc
                            ? 'bg-[#1D3E78] text-white'
                            : 'text-[#62625C] hover:bg-[#F5F5F3] hover:text-[#1D3E78]'
                        }`}
                      >
                        <Link2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between border-t border-[#E4E4E0]/70 pt-1.5 font-mono text-[10px] text-[#62625C] tabular-nums">
                      <span>
                        {formatDateShort(eff?.effectiveStart || task.startDate)}–
                        {formatDateShort(eff?.effectiveEnd || task.endDate)}
                      </span>
                      <span
                        className={
                          task.status === 'completada'
                            ? 'font-sans font-medium text-[#165B3F]'
                            : eff?.isOverdue
                            ? 'font-sans font-medium text-[#9E2A2B]'
                            : 'font-sans'
                        }
                      >
                        {STATUS_LABEL[task.status]}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4E0] px-5 py-2.5 text-xs text-[#62625C]">
        <span>
          Haz clic en el ícono de enlace de un nodo y luego en otro para crear una dependencia.
        </span>
        {quickOnly && (
          <span className="font-medium text-[#165B3F]">
            Resaltando tareas de resolución rápida y sencilla.
          </span>
        )}
      </div>
    </section>
  );
}
