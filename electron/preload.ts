import { contextBridge, ipcRenderer } from 'electron';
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
  type ExecuteRequestInput,
  type ExecuteRequestResult,
  type Collection,
  type SavedRequest,
  type HistoryEntry,
  type HistoryPage,
  type Environment,
  type KeyValueRow,
  type CollectionRunResult,
  type NetworkSupportCheck,
} from '../src/shared/contracts/ipc.js';

const wirecraftApi: Window['wirecraft'] = {
  // ── HTTP execution ────────────────────────────────────────────────────────
  executeRequest: (input: ExecuteRequestInput) =>
    ipcRenderer.invoke(EXECUTE_REQUEST_CHANNEL, input) as Promise<ExecuteRequestResult>,
  cancelRequest: (requestId: string) => ipcRenderer.send(CANCEL_REQUEST_CHANNEL, requestId),

  // ── Collections ───────────────────────────────────────────────────────────
  listCollections: () => ipcRenderer.invoke(LIST_COLLECTIONS_CHANNEL) as Promise<Collection[]>,
  createCollection: (name) => ipcRenderer.invoke(CREATE_COLLECTION_CHANNEL, name) as Promise<Collection>,
  createFolder: (name, parentId) => ipcRenderer.invoke(CREATE_FOLDER_CHANNEL, name, parentId) as Promise<Collection>,
  renameCollection: (id, name) => ipcRenderer.invoke(RENAME_COLLECTION_CHANNEL, id, name) as Promise<void>,
  deleteCollection: (id) => ipcRenderer.invoke(DELETE_COLLECTION_CHANNEL, id) as Promise<void>,
  updateCollectionVars: (collectionId, variables) =>
    ipcRenderer.invoke(UPDATE_COLLECTION_VARS_CHANNEL, collectionId, variables) as Promise<void>,

  // ── Saved requests ─────────────────────────────────────────────────────────
  listSavedRequests: () => ipcRenderer.invoke(LIST_SAVED_REQUESTS_CHANNEL) as Promise<SavedRequest[]>,
  saveRequest: (data) => ipcRenderer.invoke(SAVE_REQUEST_CHANNEL, data) as Promise<SavedRequest>,
  deleteSavedRequest: (id) => ipcRenderer.invoke(DELETE_SAVED_REQUEST_CHANNEL, id) as Promise<void>,
  searchRequests: (query) => ipcRenderer.invoke(SEARCH_REQUESTS_CHANNEL, query) as Promise<SavedRequest[]>,
  duplicateRequest: (id) => ipcRenderer.invoke(DUPLICATE_REQUEST_CHANNEL, id) as Promise<SavedRequest>,
  moveRequest: (id, collectionId) => ipcRenderer.invoke(MOVE_REQUEST_CHANNEL, id, collectionId) as Promise<void>,

  // ── History ───────────────────────────────────────────────────────────────
  listHistory: () => ipcRenderer.invoke(LIST_HISTORY_CHANNEL) as Promise<HistoryEntry[]>,
  listHistoryPage: (limit, offset) =>
    ipcRenderer.invoke(LIST_HISTORY_PAGE_CHANNEL, limit, offset) as Promise<HistoryPage>,
  deleteHistoryEntry: (id) => ipcRenderer.invoke(DELETE_HISTORY_ENTRY_CHANNEL, id) as Promise<void>,
  clearHistory: () => ipcRenderer.invoke(CLEAR_HISTORY_CHANNEL) as Promise<void>,

  // ── Environments ──────────────────────────────────────────────────────────
  listEnvironments: () => ipcRenderer.invoke(LIST_ENVIRONMENTS_CHANNEL) as Promise<Environment[]>,
  createEnvironment: (name) => ipcRenderer.invoke(CREATE_ENVIRONMENT_CHANNEL, name) as Promise<Environment>,
  updateEnvironment: (env) => ipcRenderer.invoke(UPDATE_ENVIRONMENT_CHANNEL, env) as Promise<void>,
  deleteEnvironment: (id) => ipcRenderer.invoke(DELETE_ENVIRONMENT_CHANNEL, id) as Promise<void>,
  exportEnvironment: (envId) => ipcRenderer.invoke(EXPORT_ENVIRONMENT_CHANNEL, envId) as Promise<void>,
  importEnvironment: () => ipcRenderer.invoke(IMPORT_ENVIRONMENT_CHANNEL) as Promise<Environment | null>,

  // ── Global variables ──────────────────────────────────────────────────────
  listGlobalVariables: () => ipcRenderer.invoke(LIST_GLOBAL_VARIABLES_CHANNEL) as Promise<KeyValueRow[]>,
  updateGlobalVariables: (variables) =>
    ipcRenderer.invoke(UPDATE_GLOBAL_VARIABLES_CHANNEL, variables) as Promise<void>,

  // ── Import / export ──────────────────────────────────────────────────────
  importCurl: (cmd) =>
    ipcRenderer.invoke(IMPORT_CURL_CHANNEL, cmd) as Promise<Partial<Omit<ExecuteRequestInput, 'requestId'>>>,
  exportCurl: (input) => ipcRenderer.invoke(EXPORT_CURL_CHANNEL, input) as Promise<string>,
  importOpenApi: () =>
    ipcRenderer.invoke(IMPORT_OPENAPI_CHANNEL) as Promise<{ collection: Collection; requests: SavedRequest[] } | null>,

  // ── File picker ───────────────────────────────────────────────────────────
  pickFile: () => ipcRenderer.invoke(PICK_FILE_CHANNEL) as Promise<string | null>,

  // ── Collection runner ─────────────────────────────────────────────────────
  runCollection: (collectionId, envId) =>
    ipcRenderer.invoke(RUN_COLLECTION_CHANNEL, collectionId, envId) as Promise<CollectionRunResult[]>,

  // ── Auto-update ───────────────────────────────────────────────────────────
  checkForUpdate: () => ipcRenderer.invoke(CHECK_FOR_UPDATE_CHANNEL) as Promise<void>,
  onUpdateAvailable: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, version: string) => cb(version);
    ipcRenderer.on(UPDATE_AVAILABLE_CHANNEL, handler);
    return () => ipcRenderer.removeListener(UPDATE_AVAILABLE_CHANNEL, handler);
  },

  // ── Enterprise network support checks ───────────────────────────────────
  getNetworkSupport: () =>
    ipcRenderer.invoke(GET_NETWORK_SUPPORT_CHANNEL) as Promise<NetworkSupportCheck[]>,
};

contextBridge.exposeInMainWorld('wirecraft', wirecraftApi);
