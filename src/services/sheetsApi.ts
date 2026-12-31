import type { ProgramMeta, ProjectData, SheetConnection } from '../types';
import {
  SHEET_TABS,
  parseHabitsFromRows,
  parseProgramMetaFromRows,
  parseReadingsFromRows,
  parseTasksFromRows,
  serializeHabitsToRows,
  serializeProgramMetaToRows,
  serializeReadingsToRows,
  serializeTasksToRows,
} from '../utils/sheetsCodec';

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

async function sheetsFetch<T>(
  url: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let detail = '';
    let reason = '';
    try {
      const errBody = await res.json();
      detail = errBody?.error?.message || '';
      const firstDetail = Array.isArray(errBody?.error?.details)
        ? errBody.error.details[0]
        : null;
      reason = firstDetail?.reason || errBody?.error?.errors?.[0]?.reason || '';
    } catch {
      detail = '';
      reason = '';
    }

    if (res.status === 401) {
      throw new SheetsApiError(
        'Tu sesión de Google expiró. Vuelve a iniciar sesión para sincronizar.',
        401
      );
    }

    if (res.status === 403) {
      const combined = `${reason} ${detail}`.toLowerCase();
      if (
        combined.includes('scope') ||
        combined.includes('insufficient')
      ) {
        throw new SheetsApiError(
          'Falta otorgar permiso de Google Sheets. Vuelve a conectar tu cuenta y marca la casilla para ver, editar y crear hojas de cálculo.',
          403
        );
      }
      if (
        combined.includes('service_disabled') ||
        combined.includes('has not been used') ||
        combined.includes('disabled')
      ) {
        throw new SheetsApiError(
          `La API de Google Sheets está deshabilitada en el proyecto de Google Cloud. Habilítala en Google Cloud Console → APIs y servicios → Google Sheets API. (${detail})`,
          403
        );
      }
      throw new SheetsApiError(
        detail
          ? `Google Sheets rechazó el acceso (403): ${detail}`
          : 'No tienes permiso para acceder o editar esta hoja de cálculo. Verifica que sea tuya o esté compartida con tu cuenta.',
        403
      );
    }

    if (res.status === 404) {
      throw new SheetsApiError(
        'No se encontró la hoja de cálculo. Revisa el enlace o ID ingresado.',
        404
      );
    }

    throw new SheetsApiError(
      detail || `Error de Google Sheets (${res.status}).`,
      res.status
    );
  }
  return res.json() as Promise<T>;
}

interface SpreadsheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl: string;
  properties: { title: string };
  sheets: Array<{ properties: { title: string; sheetId: number } }>;
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  token: string
): Promise<SpreadsheetMetadata> {
  return sheetsFetch<SpreadsheetMetadata>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(title,sheetId)`,
    token
  );
}

/**
 * Ensures the 4 structured tabs exist on a linked spreadsheet before writing.
 */
async function ensureProjectTabsExist(
  spreadsheetId: string,
  existingTabNames: string[],
  token: string
): Promise<string[]> {
  const required = Object.values(SHEET_TABS);
  const missing = required.filter((name) => !existingTabNames.includes(name));
  if (missing.length === 0) return existingTabNames;

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    }
  );
  return [...existingTabNames, ...missing];
}

export async function createProjectSpreadsheet(
  title: string,
  initialData: ProjectData,
  token: string
): Promise<SheetConnection> {
  const created = await sheetsFetch<SpreadsheetMetadata>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: title.trim() || 'Cuaderno de Exposición' },
        sheets: Object.values(SHEET_TABS).map((tabTitle) => ({
          properties: {
            title: tabTitle,
            gridProperties: { frozenRowCount: 1 },
          },
        })),
      }),
    }
  );

  await pushProjectToSpreadsheet(created.spreadsheetId, initialData, token);

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties.title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    lastSyncedAt: new Date().toISOString(),
    lastSyncDirection: 'create',
    tabNames: Object.values(SHEET_TABS),
  };
}

export async function pullProjectFromSpreadsheet(
  spreadsheetId: string,
  fallbackMeta: ProgramMeta,
  token: string
): Promise<{ data: ProjectData; connection: SheetConnection }> {
  const meta = await fetchSpreadsheetMetadata(spreadsheetId, token);
  const tabNames = meta.sheets.map((s) => s.properties.title);

  // Pull only tabs that actually exist (never assume tab names exist blindly).
  const rangesToFetch: string[] = [];
  const hasTasksTab = tabNames.includes(SHEET_TABS.TASKS);
  const hasHabitsTab = tabNames.includes(SHEET_TABS.HABITS);
  const hasReadingsTab = tabNames.includes(SHEET_TABS.READINGS);
  const hasProgramTab = tabNames.includes(SHEET_TABS.PROGRAM);

  if (hasTasksTab) rangesToFetch.push(`'${SHEET_TABS.TASKS}'!A1:P1000`);
  else if (tabNames.length > 0) rangesToFetch.push(`'${tabNames[0]}'!A1:P1000`);

  if (hasHabitsTab) rangesToFetch.push(`'${SHEET_TABS.HABITS}'!A1:H500`);
  if (hasReadingsTab) rangesToFetch.push(`'${SHEET_TABS.READINGS}'!A1:L500`);
  if (hasProgramTab) rangesToFetch.push(`'${SHEET_TABS.PROGRAM}'!A1:B100`);

  const query = rangesToFetch
    .map((r) => `ranges=${encodeURIComponent(r)}`)
    .join('&');

  const res = await sheetsFetch<{
    valueRanges?: Array<{ range: string; values?: unknown[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${query}`,
    token
  );

  const ranges = res.valueRanges || [];
  let cursor = 0;

  const taskRows = ranges[cursor++]?.values || [];
  const habitRows = hasHabitsTab ? ranges[cursor++]?.values || [] : [];
  const readingRows = hasReadingsTab ? ranges[cursor++]?.values || [] : [];
  const programRows = hasProgramTab ? ranges[cursor++]?.values || [] : [];

  const parsedData: ProjectData = {
    meta: parseProgramMetaFromRows(programRows, fallbackMeta),
    tasks: parseTasksFromRows(taskRows),
    habits: parseHabitsFromRows(habitRows),
    readings: parseReadingsFromRows(readingRows),
  };

  return {
    data: parsedData,
    connection: {
      spreadsheetId: meta.spreadsheetId,
      spreadsheetTitle: meta.properties.title,
      spreadsheetUrl:
        meta.spreadsheetUrl ||
        `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
      lastSyncedAt: new Date().toISOString(),
      lastSyncDirection: 'pull',
      tabNames,
    },
  };
}

export async function pushProjectToSpreadsheet(
  spreadsheetId: string,
  data: ProjectData,
  token: string
): Promise<SheetConnection> {
  const meta = await fetchSpreadsheetMetadata(spreadsheetId, token);
  const existingTabs = meta.sheets.map((s) => s.properties.title);
  const finalTabs = await ensureProjectTabsExist(spreadsheetId, existingTabs, token);

  // Clear existing rows first so removed items in the app are cleanly removed from the Sheet.
  const clearRanges = Object.values(SHEET_TABS).map((tab) => `'${tab}'!A1:P1000`);
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({ ranges: clearRanges }),
    }
  );

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `'${SHEET_TABS.TASKS}'!A1`,
            values: serializeTasksToRows(data.tasks),
          },
          {
            range: `'${SHEET_TABS.HABITS}'!A1`,
            values: serializeHabitsToRows(data.habits),
          },
          {
            range: `'${SHEET_TABS.READINGS}'!A1`,
            values: serializeReadingsToRows(data.readings),
          },
          {
            range: `'${SHEET_TABS.PROGRAM}'!A1`,
            values: serializeProgramMetaToRows(data.meta),
          },
        ],
      }),
    }
  );

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetTitle: meta.properties.title,
    spreadsheetUrl:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}/edit`,
    lastSyncedAt: new Date().toISOString(),
    lastSyncDirection: 'push',
    tabNames: finalTabs,
  };
}
