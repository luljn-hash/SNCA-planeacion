import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  LogIn,
  Unlink,
} from 'lucide-react';
import type { ProgramMeta, ProjectData, SheetConnection, SheetDiffSummary } from '../types';
import {
  parseSpreadsheetId,
  rowsToCsv,
  serializeHabitsToRows,
  serializeProgramMetaToRows,
  serializeReadingsToRows,
  serializeTasksToRows,
} from '../utils/sheetsCodec';

interface SheetsSyncViewProps {
  project: ProjectData;
  connection: SheetConnection | null;
  hasGoogleToken: boolean;
  userEmail: string | null;
  syncBusy: boolean;
  syncError: string | null;
  syncNotice: string | null;
  pendingDiff: {
    direction: 'pull' | 'push';
    summary: SheetDiffSummary;
    onConfirm: () => void;
    onCancel: () => void;
  } | null;
  onSignIn: () => void;
  onCreateSheet: (title: string) => void;
  onLinkSheet: (spreadsheetId: string) => void;
  onPreviewPull: () => void;
  onPreviewPush: () => void;
  onDisconnectSheet: () => void;
  onUpdateMeta: (meta: ProgramMeta) => void;
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rowsToCsv(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SheetsSyncView({
  project,
  connection,
  hasGoogleToken,
  userEmail,
  syncBusy,
  syncError,
  syncNotice,
  pendingDiff,
  onSignIn,
  onCreateSheet,
  onLinkSheet,
  onPreviewPull,
  onPreviewPush,
  onDisconnectSheet,
  onUpdateMeta,
}: SheetsSyncViewProps) {
  const [newTitle, setNewTitle] = useState(project.meta.title || 'Cuaderno de Exposición');
  const [linkInput, setLinkInput] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [metaDraft, setMetaDraft] = useState<ProgramMeta>(project.meta);

  useEffect(() => {
    setMetaDraft(project.meta);
  }, [project.meta]);

  const handleLinkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseSpreadsheetId(linkInput);
    if (!id) {
      setLinkError('Pega un enlace válido de Google Sheets o el ID de la hoja.');
      return;
    }
    setLinkError(null);
    onLinkSheet(id);
  };

  const handleMetaSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateMeta(metaDraft);
  };

  return (
    <div className="space-y-6">
      {/* Main Google Sheets Connection Card */}
      <section className="rounded-lg border border-[#E4E4E0] bg-white p-6 dark:border-[#2A2F36] dark:bg-[#171A1F]">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E4E4E0] pb-5 dark:border-[#2A2F36]">
          <div>
            <p className="text-xs text-[#62625C] dark:text-[#9B9E96]">Sincronización bidireccional</p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-[#141413] dark:text-[#F0F0EC]">
              Google Sheets
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-[#62625C] dark:text-[#9B9E96]">
              Modifica fechas, estados, hábitos o lecturas directamente en tu hoja de cálculo y tráelos a la app, o empuja los cambios del cronograma y el mapa de nodos de vuelta a la hoja.
            </p>
          </div>

          {hasGoogleToken && userEmail && (
            <span className="font-mono text-xs text-[#165B3F] dark:text-[#68C296]">
              Conectado · {userEmail}
            </span>
          )}
        </div>

        {syncError && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#9E2A2B]/25 bg-[#FAEEEE] px-4 py-3 text-sm text-[#9E2A2B] dark:border-[#F07178]/35 dark:bg-[#2F191B] dark:text-[#F6A6AA]"
          >
            <span>{syncError}</span>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-[#1D3E78] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#16305E]"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Reconectar Google</span>
            </button>
          </div>
        )}

        {syncNotice && (
          <p className="mt-4 rounded-md border border-[#165B3F]/25 bg-[#EDF4F0] px-4 py-2.5 text-sm text-[#165B3F] dark:border-[#68C296]/35 dark:bg-[#152B22] dark:text-[#86D7AE]">
            {syncNotice}
          </p>
        )}

        {!hasGoogleToken ? (
          <div className="mt-6 flex flex-col items-start gap-4 rounded-md border border-[#E4E4E0] bg-[#FAFAFA] p-5 dark:border-[#2A2F36] dark:bg-[#1C2026] sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium text-[#141413] dark:text-[#F0F0EC]">
                {userEmail
                  ? `Sesión activa (${userEmail}) — reactiva el permiso de Google Sheets`
                  : 'Inicia sesión con Google para crear o vincular tu hoja'}
              </p>
              <p className="mt-0.5 text-xs text-[#62625C] dark:text-[#9B9E96]">
                {userEmail
                  ? 'Por seguridad, al recargar la página no guardamos el permiso temporal de Google Sheets en el navegador. Un clic lo reactiva sin perder tus cambios.'
                  : 'Solo solicitamos permiso para leer y editar hojas de Google Sheets cuando tú lo confirmas.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="gsi-material-button shrink-0"
            >
              <span className="gsi-material-button-content-wrapper">
                <span className="gsi-material-button-icon" aria-hidden="true">
                  <svg viewBox="0 0 48 48" className="block h-5 w-5">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </span>
                <span>
                  {userEmail ? 'Reactivar Google Sheets' : 'Iniciar sesión con Google'}
                </span>
              </span>
            </button>
          </div>
        ) : connection ? (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#E4E4E0] bg-[#FAFAFA] p-4 dark:border-[#2A2F36] dark:bg-[#1C2026]">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#141413] dark:text-[#F0F0EC]">
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#165B3F] dark:text-[#68C296]" />
                  <span className="truncate">{connection.spreadsheetTitle}</span>
                </div>
                <p className="mt-1 font-mono text-[11px] text-[#62625C] dark:text-[#9B9E96]">
                  ID: {connection.spreadsheetId}
                  {connection.lastSyncedAt
                    ? ` · Última sincronización: ${new Date(connection.lastSyncedAt).toLocaleString('es-ES')}`
                    : ''}
                </p>
                <p className="mt-0.5 text-[11px] text-[#62625C] dark:text-[#9B9E96]">
                  Pestañas detectadas: {connection.tabNames.join(' · ')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={connection.spreadsheetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#E4E4E0] bg-white px-3 py-2 text-xs font-medium text-[#1D3E78] hover:bg-[#EEF2F8] dark:border-[#2A2F36] dark:bg-[#171A1F] dark:text-[#8AB4F8] dark:hover:bg-[#1E2A3D]"
                >
                  <span>Abrir en Sheets</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={onDisconnectSheet}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#E4E4E0] bg-white px-3 py-2 text-xs font-medium text-[#62625C] hover:border-[#9E2A2B] hover:text-[#9E2A2B] dark:border-[#2A2F36] dark:bg-[#171A1F] dark:text-[#9B9E96] dark:hover:border-[#F07178] dark:hover:text-[#F07178]"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  <span>Desvincular</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-md border border-[#E4E4E0] p-4 dark:border-[#2A2F36] dark:bg-[#1C2026]/50">
                <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F0F0EC]">
                  Traer cambios desde Sheets → App
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#62625C] dark:text-[#9B9E96]">
                  Lee las pestañas Tareas, Habitos, Lecturas y Programa y te muestra el resumen de diferencias antes de actualizar la app.
                </p>
                <button
                  type="button"
                  onClick={onPreviewPull}
                  disabled={syncBusy}
                  className="mt-4 inline-flex items-center gap-2 whitespace-nowrap rounded-md border border-[#1D3E78] bg-white px-4 py-2 text-sm font-medium text-[#1D3E78] transition-colors hover:bg-[#EEF2F8] disabled:opacity-60 dark:border-[#5E93F0]/70 dark:bg-[#171A1F] dark:text-[#8AB4F8] dark:hover:bg-[#1E2A3D]"
                >
                  <ArrowDownToLine className="h-4 w-4" />
                  <span>{syncBusy ? 'Leyendo…' : 'Revisar y traer cambios'}</span>
                </button>
              </div>

              <div className="rounded-md border border-[#E4E4E0] p-4 dark:border-[#2A2F36] dark:bg-[#1C2026]/50">
                <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F0F0EC]">
                  Enviar cambios desde App → Sheets
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#62625C] dark:text-[#9B9E96]">
                  Compara tu proyecto actual con la hoja vinculada y te pide confirmación explícita antes de sobrescribir las pestañas.
                </p>
                <button
                  type="button"
                  onClick={onPreviewPush}
                  disabled={syncBusy}
                  className="mt-4 inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-[#1D3E78] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#16305E] disabled:opacity-60"
                >
                  <ArrowUpFromLine className="h-4 w-4" />
                  <span>{syncBusy ? 'Preparando…' : 'Revisar y enviar cambios'}</span>
                </button>
              </div>
            </div>

            {pendingDiff && (
              <div className="rounded-md border border-[#1D3E78]/40 bg-[#EEF2F8]/60 p-5 dark:border-[#5E93F0]/40 dark:bg-[#1A2436]">
                <h4 className="text-sm font-semibold text-[#141413] dark:text-[#F0F0EC]">
                  {pendingDiff.direction === 'pull'
                    ? 'Confirmar importación desde Google Sheets hacia la app'
                    : 'Confirmar actualización de Google Sheets desde la app'}
                </h4>
                <p className="mt-1 text-xs text-[#464642] dark:text-[#C8C8C0] tabular-nums">
                  Tareas nuevas: {pendingDiff.summary.tasksAdded} · Modificadas:{' '}
                  {pendingDiff.summary.tasksUpdated} · Quitadas: {pendingDiff.summary.tasksRemoved}{' '}
                  · Hábitos con cambios: {pendingDiff.summary.habitsChanged} · Lecturas con cambios:{' '}
                  {pendingDiff.summary.readingsChanged}
                  {pendingDiff.summary.metaChanged ? ' · Datos del programa actualizados' : ''}
                </p>
                {pendingDiff.summary.details.length > 0 && (
                  <ul className="studio-scroll mt-3 max-h-36 space-y-1 overflow-y-auto border-y border-[#1D3E78]/20 py-2 font-mono text-[11px] text-[#2A2A27] dark:border-[#5E93F0]/25 dark:text-[#D5D5CE]">
                    {pendingDiff.summary.details.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                )}
                <div className="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={pendingDiff.onConfirm}
                    disabled={syncBusy}
                    className="rounded-md bg-[#1D3E78] px-4 py-2 text-xs font-medium text-white hover:bg-[#16305E] disabled:opacity-60"
                  >
                    {syncBusy
                      ? 'Sincronizando…'
                      : pendingDiff.direction === 'pull'
                      ? 'Confirmar y aplicar en la app'
                      : 'Confirmar y escribir en Sheets'}
                  </button>
                  <button
                    type="button"
                    onClick={pendingDiff.onCancel}
                    disabled={syncBusy}
                    className="rounded-md border border-[#E4E4E0] bg-white px-4 py-2 text-xs font-medium text-[#141413] hover:bg-[#F5F5F3] dark:border-[#2A2F36] dark:bg-[#1C2026] dark:text-[#F0F0EC] dark:hover:bg-[#262B33]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Create new Sheet */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onCreateSheet(newTitle);
              }}
              className="flex flex-col rounded-md border border-[#E4E4E0] p-5 dark:border-[#2A2F36] dark:bg-[#1C2026]/50"
            >
              <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F0F0EC]">
                Crear una nueva Google Sheet
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#62625C] dark:text-[#9B9E96]">
                Genera automáticamente las 4 pestañas con encabezados fijos y carga tus datos actuales.
              </p>
              <label htmlFor="sheet-new-title" className="mt-4 block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                Nombre de la hoja
              </label>
              <input
                id="sheet-new-title"
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="mt-1 rounded-md border border-[#E4E4E0] bg-white px-3 py-2 text-sm text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              />
              <button
                type="submit"
                disabled={syncBusy}
                className="mt-4 inline-flex items-center justify-center gap-2 rounded-md bg-[#1D3E78] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305E] disabled:opacity-60"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>{syncBusy ? 'Creando…' : 'Crear hoja y vincular'}</span>
              </button>
            </form>

            {/* Link existing Sheet */}
            <form
              onSubmit={handleLinkSubmit}
              className="flex flex-col rounded-md border border-[#E4E4E0] p-5 dark:border-[#2A2F36] dark:bg-[#1C2026]/50"
            >
              <h3 className="text-sm font-semibold text-[#141413] dark:text-[#F0F0EC]">
                Vincular una hoja existente
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#62625C] dark:text-[#9B9E96]">
                Pega el enlace completo de tu Google Sheet o su ID. Podrás revisar cambios antes de importar.
              </p>
              <label htmlFor="sheet-link-url" className="mt-4 block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                URL o ID de Google Sheets
              </label>
              <input
                id="sheet-link-url"
                type="text"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="mt-1 rounded-md border border-[#E4E4E0] bg-white px-3 py-2 font-mono text-xs text-[#141413] placeholder:text-[#8E8E87] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:placeholder:text-[#6E737B] dark:focus:border-[#5E93F0]"
              />
              {linkError && <p className="mt-1.5 text-xs text-[#9E2A2B] dark:text-[#F07178]">{linkError}</p>}
              <button
                type="submit"
                disabled={syncBusy}
                className="mt-4 inline-flex items-center justify-center gap-2 rounded-md border border-[#1D3E78] bg-white px-4 py-2 text-sm font-medium text-[#1D3E78] hover:bg-[#EEF2F8] disabled:opacity-60 dark:border-[#5E93F0]/70 dark:bg-[#171A1F] dark:text-[#8AB4F8] dark:hover:bg-[#1E2A3D]"
              >
                <Link2 className="h-4 w-4" />
                <span>{syncBusy ? 'Verificando…' : 'Vincular hoja'}</span>
              </button>
            </form>
          </div>
        )}
      </section>

      {/* Program Metadata & Educational Link Settings */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleMetaSave}
          className="rounded-lg border border-[#E4E4E0] bg-white p-6 dark:border-[#2A2F36] dark:bg-[#171A1F] lg:col-span-8"
        >
          <h3 className="font-serif text-lg font-semibold text-[#141413] dark:text-[#F0F0EC]">
            Datos del proyecto y programa educativo
          </h3>
          <p className="mt-0.5 text-xs text-[#62625C] dark:text-[#9B9E96]">
            Esta información define el rango anual del cronograma y se guarda en la pestaña Programa.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="meta-title" className="block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                Nombre de la exposición / proyecto
              </label>
              <input
                id="meta-title"
                type="text"
                value={metaDraft.title}
                onChange={(e) => setMetaDraft({ ...metaDraft, title: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-2 text-sm text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              />
            </div>

            <div>
              <label htmlFor="meta-inst" className="block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                Institución o programa educativo
              </label>
              <input
                id="meta-inst"
                type="text"
                value={metaDraft.educationalInstitution}
                onChange={(e) =>
                  setMetaDraft({ ...metaDraft, educationalInstitution: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-2 text-sm text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              />
            </div>

            <div>
              <label htmlFor="meta-curator" className="block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                Tutoría o curaduría
              </label>
              <input
                id="meta-curator"
                type="text"
                value={metaDraft.curatorOrTutor}
                onChange={(e) => setMetaDraft({ ...metaDraft, curatorOrTutor: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-2 text-sm text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              />
            </div>

            <div>
              <label htmlFor="meta-start" className="block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                Inicio del ciclo anual
              </label>
              <input
                id="meta-start"
                type="date"
                value={metaDraft.academicCycleStart}
                onChange={(e) =>
                  setMetaDraft({ ...metaDraft, academicCycleStart: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              />
            </div>

            <div>
              <label htmlFor="meta-expo" className="block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                Fecha de inauguración / exposición
              </label>
              <input
                id="meta-expo"
                type="date"
                value={metaDraft.exhibitionDate}
                onChange={(e) => setMetaDraft({ ...metaDraft, exhibitionDate: e.target.value })}
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              />
            </div>

            <div>
              <label htmlFor="meta-end" className="block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                Cierre del ciclo anual
              </label>
              <input
                id="meta-end"
                type="date"
                value={metaDraft.academicCycleEnd}
                onChange={(e) =>
                  setMetaDraft({ ...metaDraft, academicCycleEnd: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              />
            </div>

            <div>
              <label htmlFor="meta-anchor" className="block text-xs font-medium text-[#62625C] dark:text-[#9B9E96]">
                Fecha ancla (síndrome del estudiante)
              </label>
              <input
                id="meta-anchor"
                type="date"
                value={metaDraft.studentSyndromeAnchorDate}
                onChange={(e) =>
                  setMetaDraft({ ...metaDraft, studentSyndromeAnchorDate: e.target.value })
                }
                className="mt-1 w-full rounded-md border border-[#E4E4E0] bg-white px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#1D3E78] focus:outline-none dark:border-[#2A2F36] dark:bg-[#0F1114] dark:text-[#F0F0EC] dark:focus:border-[#5E93F0]"
              />
            </div>
          </div>

          <button
            type="submit"
            className="mt-5 rounded-md bg-[#1D3E78] px-4 py-2 text-sm font-medium text-white hover:bg-[#16305E]"
          >
            Guardar datos del programa
          </button>
        </form>

        {/* Local CSV Backup / Export */}
        <aside className="rounded-lg border border-[#E4E4E0] bg-white p-6 dark:border-[#2A2F36] dark:bg-[#171A1F] lg:col-span-4">
          <h3 className="font-serif text-lg font-semibold text-[#141413] dark:text-[#F0F0EC]">
            Respaldo CSV
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#62625C] dark:text-[#9B9E96]">
            Descarga copias planas de cada pestaña compatibles con Google Sheets o Excel.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {[
              {
                label: 'Tareas.csv',
                rows: serializeTasksToRows(project.tasks),
              },
              {
                label: 'Habitos.csv',
                rows: serializeHabitsToRows(project.habits),
              },
              {
                label: 'Lecturas.csv',
                rows: serializeReadingsToRows(project.readings),
              },
              {
                label: 'Programa.csv',
                rows: serializeProgramMetaToRows(project.meta),
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => downloadCsv(item.label, item.rows)}
                className="flex items-center justify-between rounded-md border border-[#E4E4E0] px-3.5 py-2 text-xs font-medium text-[#141413] transition-colors hover:bg-[#F5F5F3] dark:border-[#2A2F36] dark:bg-[#1C2026] dark:text-[#F0F0EC] dark:hover:bg-[#262B33]"
              >
                <span className="font-mono">{item.label}</span>
                <Download className="h-3.5 w-3.5 text-[#62625C] dark:text-[#9B9E96]" />
              </button>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
