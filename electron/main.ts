import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { executeHttpRequest, inflightControllers } from '../src/main/services/http/executeRequest.js';
import {
  EXECUTE_REQUEST_CHANNEL,
  CANCEL_REQUEST_CHANNEL,
  LIST_COLLECTIONS_CHANNEL,
  CREATE_COLLECTION_CHANNEL,
  CREATE_FOLDER_CHANNEL,
  RENAME_COLLECTION_CHANNEL,
  DELETE_COLLECTION_CHANNEL,
  UPDATE_COLLECTION_VARS_CHANNEL,
  LIST_SAVED_REQUESTS_CHANNEL,
  SAVE_REQUEST_CHANNEL,
  DELETE_SAVED_REQUEST_CHANNEL,
  SEARCH_REQUESTS_CHANNEL,
  DUPLICATE_REQUEST_CHANNEL,
  MOVE_REQUEST_CHANNEL,
  LIST_HISTORY_CHANNEL,
  LIST_HISTORY_PAGE_CHANNEL,
  DELETE_HISTORY_ENTRY_CHANNEL,
  CLEAR_HISTORY_CHANNEL,
  LIST_ENVIRONMENTS_CHANNEL,
  CREATE_ENVIRONMENT_CHANNEL,
  UPDATE_ENVIRONMENT_CHANNEL,
  DELETE_ENVIRONMENT_CHANNEL,
  EXPORT_ENVIRONMENT_CHANNEL,
  IMPORT_ENVIRONMENT_CHANNEL,
  LIST_GLOBAL_VARIABLES_CHANNEL,
  UPDATE_GLOBAL_VARIABLES_CHANNEL,
  IMPORT_CURL_CHANNEL,
  EXPORT_CURL_CHANNEL,
  IMPORT_OPENAPI_CHANNEL,
  PICK_FILE_CHANNEL,
  RUN_COLLECTION_CHANNEL,
  CHECK_FOR_UPDATE_CHANNEL,
  UPDATE_AVAILABLE_CHANNEL,
  GET_NETWORK_SUPPORT_CHANNEL,
} from '../src/shared/contracts/ipc.js';
import {
  listCollections,
  createCollection,
  renameCollection,
  deleteCollection,
  updateCollectionVariables,
  listSavedRequests,
  saveRequest,
  deleteSavedRequest,
  searchRequests,
  duplicateSavedRequest,
  moveSavedRequest,
  listEnvironments,
  getEnvironment,
  createEnvironment,
  updateEnvironment,
  deleteEnvironment,
  getGlobalVariables,
  setGlobalVariables,
  listHistory,
  listHistoryPage,
  deleteHistoryEntry,
  appendHistory,
  clearHistory,
} from '../src/main/services/storage/store.js';
import { parseCurl, toCurl } from '../src/main/services/curl/curlParser.js';
import { importOpenApi } from '../src/main/services/openapi/openApiImporter.js';
import { logger } from '../src/main/services/observability/logger.js';
import { getEnterpriseNetworkSupportMatrix } from '../src/main/services/network/networkSupport.js';
import { runStartupHealthChecks } from '../src/main/services/health/runtimeHealth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Zod schemas ──────────────────────────────────────────────────────────────

const KeyValueRowSchema = z.object({
  id: z.string(),
  key: z.string(),
  value: z.string(),
  enabled: z.boolean(),
  fieldType: z.enum(['text', 'file']).optional(),
  filePath: z.string().optional(),
  fileName: z.string().optional(),
  fileContentType: z.string().optional(),
});

const AuthConfigSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('bearer'), token: z.string() }),
  z.object({ type: z.literal('basic'), username: z.string(), password: z.string() }),
  z.object({
    type: z.literal('apikey'),
    placement: z.enum(['header', 'query']),
    key: z.string(),
    value: z.string(),
  }),
]);

const BodyTypeSchema = z.enum(['none', 'json', 'form', 'raw', 'multipart', 'graphql']);
const RawBodyModeSchema = z.enum(['text', 'json', 'xml', 'html', 'javascript']);

const DraftRequestSchema = z.object({
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'TRACE']),
  url: z.string(),
  headers: z.array(KeyValueRowSchema),
  queryParams: z.array(KeyValueRowSchema),
  auth: AuthConfigSchema,
  bodyType: BodyTypeSchema,
  body: z.string(),
  formFields: z.array(KeyValueRowSchema),
  timeoutMs: z.number().int().positive().max(300_000),
  rawBodyMode: RawBodyModeSchema.optional(),
  sslVerify: z.boolean().optional(),
  followRedirects: z.boolean().optional(),
  graphqlVariables: z.string().optional(),
  preRequestScript: z.string().optional(),
  postResponseScript: z.string().optional(),
});

const ExecuteRequestInputSchema = DraftRequestSchema.extend({
  requestId: z.string().uuid(),
});

const EnvironmentSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(200),
  variables: z.array(KeyValueRowSchema),
});

const SaveInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(500),
  collectionId: z.string().uuid().nullable(),
  request: DraftRequestSchema,
});

const interpolate = (text: string, vars: Record<string, string>): string =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? `{{${key}}}`);

const buildEnvironmentVars = (envId: string | null): Record<string, string> => {
  if (!envId) return {};

  const env = getEnvironment(envId);
  if (!env) return {};

  return Object.fromEntries(
    env.variables
      .filter((variable) => variable.enabled && variable.key.trim())
      .map((variable) => [variable.key, variable.value]),
  );
};

const interpolateDraftRequest = (
  request: z.infer<typeof DraftRequestSchema>,
  vars: Record<string, string>,
): z.infer<typeof DraftRequestSchema> => ({
  ...request,
  url: interpolate(request.url, vars),
  headers: request.headers.map((row) => ({ ...row, value: interpolate(row.value, vars) })),
  queryParams: request.queryParams.map((row) => ({ ...row, value: interpolate(row.value, vars) })),
  body: interpolate(request.body, vars),
  formFields: request.formFields.map((row) => ({ ...row, value: interpolate(row.value, vars) })),
  graphqlVariables: request.graphqlVariables
    ? interpolate(request.graphqlVariables, vars)
    : request.graphqlVariables,
  preRequestScript: request.preRequestScript
    ? interpolate(request.preRequestScript, vars)
    : request.preRequestScript,
  postResponseScript: request.postResponseScript
    ? interpolate(request.postResponseScript, vars)
    : request.postResponseScript,
});

// ─── Validation helpers ───────────────────────────────────────────────────────

/** Wrap a zero-arg IPC handler. */
const handle0 = (channel: string, fn: () => unknown) => {
  ipcMain.handle(channel, () => fn());
};

/** Wrap a single-arg IPC handler with Zod validation. */
const handle1 = <T>(channel: string, schema: z.ZodType<T>, fn: (a: T) => unknown) => {
  ipcMain.handle(channel, (_e, raw: unknown) => {
    const result = schema.safeParse(raw);
    if (!result.success) throw new Error(`[${channel}] ${result.error.message}`);
    return fn(result.data);
  });
};

/** Wrap a two-arg IPC handler with Zod validation. */
const handle2 = <A, B>(
  channel: string,
  schemaA: z.ZodType<A>,
  schemaB: z.ZodType<B>,
  fn: (a: A, b: B) => unknown,
) => {
  ipcMain.handle(channel, (_e, rawA: unknown, rawB: unknown) => {
    const a = schemaA.parse(rawA);
    const b = schemaB.parse(rawB);
    return fn(a, b);
  });
};

// ─── Window factory ───────────────────────────────────────────────────────────

const createMainWindow = async () => {
  const window = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1120,
    minHeight: 760,
    backgroundColor: '#0f172a',
    title: 'WireCraft',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,   // P1: enable renderer sandbox
    },
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    await window.loadURL(devServerUrl);
    window.webContents.openDevTools({ mode: 'detach' });
    return window;
  }

  await window.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  return window;
};

// ─── IPC handlers ─────────────────────────────────────────────────────────────

// ── HTTP execution ────────────────────────────────────────────────────────────

handle1(EXECUTE_REQUEST_CHANNEL, ExecuteRequestInputSchema, async (input) => {
  // Store the ORIGINAL request in history (before auth/body expansion)
  const { requestId: _rid, ...requestWithoutId } = input;
  const result = await executeHttpRequest(input);
  appendHistory(requestWithoutId, result);
  return result;
});

ipcMain.on(CANCEL_REQUEST_CHANNEL, (_event, requestId: string) => {
  if (typeof requestId !== 'string') return;
  const controller = inflightControllers.get(requestId);
  if (controller) controller.abort('cancelled');
});

// ── Collections ───────────────────────────────────────────────────────────────

handle0(LIST_COLLECTIONS_CHANNEL, listCollections);
handle1(CREATE_COLLECTION_CHANNEL, z.string().min(1).max(200), (name) => createCollection(name));
handle2(
  CREATE_FOLDER_CHANNEL,
  z.string().min(1).max(200),
  z.string().uuid(),
  (name, parentId) => createCollection(name, parentId),
);
handle2(
  RENAME_COLLECTION_CHANNEL,
  z.string().uuid(),
  z.string().min(1).max(200),
  (id, name) => renameCollection(id, name),
);
handle1(DELETE_COLLECTION_CHANNEL, z.string().uuid(), (id) => deleteCollection(id));
handle2(
  UPDATE_COLLECTION_VARS_CHANNEL,
  z.string().uuid(),
  z.array(KeyValueRowSchema),
  (collectionId, variables) => updateCollectionVariables(collectionId, variables),
);

// ── Saved requests ────────────────────────────────────────────────────────────

handle0(LIST_SAVED_REQUESTS_CHANNEL, listSavedRequests);
handle1(SAVE_REQUEST_CHANNEL, SaveInputSchema, (data) => saveRequest(data));
handle1(DELETE_SAVED_REQUEST_CHANNEL, z.string().uuid(), (id) => deleteSavedRequest(id));
handle1(SEARCH_REQUESTS_CHANNEL, z.string(), (query) => searchRequests(query));handle1(DUPLICATE_REQUEST_CHANNEL, z.string().uuid(), (id) => duplicateSavedRequest(id));
handle2(
  MOVE_REQUEST_CHANNEL,
  z.string().uuid(),
  z.string().uuid().nullable(),
  (id, collectionId) => moveSavedRequest(id, collectionId),
);
// ── History ───────────────────────────────────────────────────────────────────

handle0(LIST_HISTORY_CHANNEL, listHistory);
handle2(
  LIST_HISTORY_PAGE_CHANNEL,
  z.number().int().positive().max(200),
  z.number().int().min(0),
  (limit, offset) => listHistoryPage(limit, offset),
);
handle1(DELETE_HISTORY_ENTRY_CHANNEL, z.string().uuid(), (id) => deleteHistoryEntry(id));
handle0(CLEAR_HISTORY_CHANNEL, clearHistory);

// ── Environments ──────────────────────────────────────────────────────────────

handle0(LIST_ENVIRONMENTS_CHANNEL, listEnvironments);
handle1(CREATE_ENVIRONMENT_CHANNEL, z.string().min(1).max(200), (name) => createEnvironment(name));
handle1(UPDATE_ENVIRONMENT_CHANNEL, EnvironmentSchema, (env) => updateEnvironment(env));
handle1(DELETE_ENVIRONMENT_CHANNEL, z.string().uuid(), (id) => deleteEnvironment(id));
handle1(EXPORT_ENVIRONMENT_CHANNEL, z.string().uuid(), async (envId) => {
  const env = getEnvironment(envId);
  if (!env) throw new Error('Environment not found');
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Export Environment',
    defaultPath: `${env.name}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePath) return;
  const data = { name: env.name, variables: env.variables };
  await writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
});

handle0(IMPORT_ENVIRONMENT_CHANNEL, async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Import Environment',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (canceled || !filePaths[0]) return null;
  let data: { name?: string; variables?: unknown };
  try {
    data = JSON.parse(await readFile(filePaths[0], 'utf8')) as { name?: string; variables?: unknown };
  } catch {
    throw new Error('Could not parse the selected file as JSON.');
  }
  const name = (typeof data.name === 'string' && data.name.trim()) ? data.name.trim() : 'Imported Environment';
  const env = createEnvironment(name);
  if (Array.isArray(data.variables)) {
    const validVars = (data.variables as unknown[]).filter(
      (v): v is { id: string; key: string; value: string; enabled: boolean } =>
        typeof v === 'object' && v !== null &&
        'key' in v && 'value' in v,
    ).map((v) => ({
      id: crypto.randomUUID(),
      key: String(v.key),
      value: String(v.value),
      enabled: typeof (v as { enabled?: unknown }).enabled === 'boolean' ? (v as { enabled: boolean }).enabled : true,
    }));
    env.variables = validVars;
    updateEnvironment(env);
  }
  return env;
});

// ── Global variables ──────────────────────────────────────────────────────────────

handle0(LIST_GLOBAL_VARIABLES_CHANNEL, () => getGlobalVariables());
handle1(UPDATE_GLOBAL_VARIABLES_CHANNEL, z.array(KeyValueRowSchema), (variables) => setGlobalVariables(variables));
// ── cURL import / export ──────────────────────────────────────────────────────

handle1(IMPORT_CURL_CHANNEL, z.string().min(1), (cmd) => parseCurl(cmd));
handle1(EXPORT_CURL_CHANNEL, DraftRequestSchema, (input) => toCurl(input));

// ── OpenAPI import ────────────────────────────────────────────────────────────

handle0(IMPORT_OPENAPI_CHANNEL, importOpenApi);
// ── File picker ─────────────────────────────────────────────────────────────────────────

handle0(PICK_FILE_CHANNEL, async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog({ properties: ['openFile'] });
  return canceled ? null : (filePaths[0] ?? null);
});
// ── Collection runner ─────────────────────────────────────────────────────────

handle2(
  RUN_COLLECTION_CHANNEL,
  z.string().uuid(),
  z.string().uuid().nullable(),
  async (collectionId, envId) => {
    const requests = listSavedRequests().filter((r) => r.collectionId === collectionId);
    const results = [];
    const envVars = buildEnvironmentVars(envId);
    for (const req of requests) {
      try {
        const response = await executeHttpRequest(
          {
            ...interpolateDraftRequest(req.request, envVars),
            requestId: crypto.randomUUID(),
          },
          envVars,
        );
        results.push({ savedRequestId: req.id, name: req.name, response });
      } catch (err) {
        results.push({
          savedRequestId: req.id,
          name: req.name,
          response: null,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return results;
  },
);

// ── Auto-update ───────────────────────────────────────────────────────────────
// Wired here; requires a `publish` config + electron-updater package to activate.
// For now, the channel is registered and the handler is a no-op in dev mode.

handle0(CHECK_FOR_UPDATE_CHANNEL, async () => {
  if (!app.isPackaged) return; // skip in dev
  try {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore — electron-updater is optional
    const { autoUpdater } = await import('electron-updater');
    autoUpdater.checkForUpdatesAndNotify();
  } catch {
    // electron-updater not installed — silently skip
  }
});

handle0(GET_NETWORK_SUPPORT_CHANNEL, () => getEnterpriseNetworkSupportMatrix());

// ─── App lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  runStartupHealthChecks();
  logger.info('network.support.matrix', {
    checks: getEnterpriseNetworkSupportMatrix(),
  });

  const win = await createMainWindow();

  // Forward auto-update events to renderer if electron-updater is present
  try {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore — electron-updater is optional
    const { autoUpdater } = await import('electron-updater');
    autoUpdater.on('update-available', (info: { version?: string }) => {
      win.webContents.send(UPDATE_AVAILABLE_CHANNEL, String(info.version ?? ''));
    });
  } catch { /* not installed */ }

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) await createMainWindow();
  });
}).catch((error) => {
  logger.error('app.startup.failed', {
    error: error instanceof Error ? error.message : String(error),
  });
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
