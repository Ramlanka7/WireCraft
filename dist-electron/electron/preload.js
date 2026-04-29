import { contextBridge, ipcRenderer } from 'electron';
import { EXECUTE_REQUEST_CHANNEL, CANCEL_REQUEST_CHANNEL, LIST_COLLECTIONS_CHANNEL, CREATE_COLLECTION_CHANNEL, CREATE_FOLDER_CHANNEL, RENAME_COLLECTION_CHANNEL, DELETE_COLLECTION_CHANNEL, UPDATE_COLLECTION_VARS_CHANNEL, LIST_SAVED_REQUESTS_CHANNEL, SAVE_REQUEST_CHANNEL, DELETE_SAVED_REQUEST_CHANNEL, SEARCH_REQUESTS_CHANNEL, DUPLICATE_REQUEST_CHANNEL, MOVE_REQUEST_CHANNEL, LIST_HISTORY_CHANNEL, LIST_HISTORY_PAGE_CHANNEL, DELETE_HISTORY_ENTRY_CHANNEL, CLEAR_HISTORY_CHANNEL, LIST_ENVIRONMENTS_CHANNEL, CREATE_ENVIRONMENT_CHANNEL, UPDATE_ENVIRONMENT_CHANNEL, DELETE_ENVIRONMENT_CHANNEL, EXPORT_ENVIRONMENT_CHANNEL, IMPORT_ENVIRONMENT_CHANNEL, LIST_GLOBAL_VARIABLES_CHANNEL, UPDATE_GLOBAL_VARIABLES_CHANNEL, IMPORT_CURL_CHANNEL, EXPORT_CURL_CHANNEL, IMPORT_OPENAPI_CHANNEL, PICK_FILE_CHANNEL, RUN_COLLECTION_CHANNEL, CHECK_FOR_UPDATE_CHANNEL, UPDATE_AVAILABLE_CHANNEL, GET_NETWORK_SUPPORT_CHANNEL, } from '../src/shared/contracts/ipc.js';
const wirecraftApi = {
    // ── HTTP execution ────────────────────────────────────────────────────────
    executeRequest: (input) => ipcRenderer.invoke(EXECUTE_REQUEST_CHANNEL, input),
    cancelRequest: (requestId) => ipcRenderer.send(CANCEL_REQUEST_CHANNEL, requestId),
    // ── Collections ───────────────────────────────────────────────────────────
    listCollections: () => ipcRenderer.invoke(LIST_COLLECTIONS_CHANNEL),
    createCollection: (name) => ipcRenderer.invoke(CREATE_COLLECTION_CHANNEL, name),
    createFolder: (name, parentId) => ipcRenderer.invoke(CREATE_FOLDER_CHANNEL, name, parentId),
    renameCollection: (id, name) => ipcRenderer.invoke(RENAME_COLLECTION_CHANNEL, id, name),
    deleteCollection: (id) => ipcRenderer.invoke(DELETE_COLLECTION_CHANNEL, id),
    updateCollectionVars: (collectionId, variables) => ipcRenderer.invoke(UPDATE_COLLECTION_VARS_CHANNEL, collectionId, variables),
    // ── Saved requests ─────────────────────────────────────────────────────────
    listSavedRequests: () => ipcRenderer.invoke(LIST_SAVED_REQUESTS_CHANNEL),
    saveRequest: (data) => ipcRenderer.invoke(SAVE_REQUEST_CHANNEL, data),
    deleteSavedRequest: (id) => ipcRenderer.invoke(DELETE_SAVED_REQUEST_CHANNEL, id),
    searchRequests: (query) => ipcRenderer.invoke(SEARCH_REQUESTS_CHANNEL, query),
    duplicateRequest: (id) => ipcRenderer.invoke(DUPLICATE_REQUEST_CHANNEL, id),
    moveRequest: (id, collectionId) => ipcRenderer.invoke(MOVE_REQUEST_CHANNEL, id, collectionId),
    // ── History ───────────────────────────────────────────────────────────────
    listHistory: () => ipcRenderer.invoke(LIST_HISTORY_CHANNEL),
    listHistoryPage: (limit, offset) => ipcRenderer.invoke(LIST_HISTORY_PAGE_CHANNEL, limit, offset),
    deleteHistoryEntry: (id) => ipcRenderer.invoke(DELETE_HISTORY_ENTRY_CHANNEL, id),
    clearHistory: () => ipcRenderer.invoke(CLEAR_HISTORY_CHANNEL),
    // ── Environments ──────────────────────────────────────────────────────────
    listEnvironments: () => ipcRenderer.invoke(LIST_ENVIRONMENTS_CHANNEL),
    createEnvironment: (name) => ipcRenderer.invoke(CREATE_ENVIRONMENT_CHANNEL, name),
    updateEnvironment: (env) => ipcRenderer.invoke(UPDATE_ENVIRONMENT_CHANNEL, env),
    deleteEnvironment: (id) => ipcRenderer.invoke(DELETE_ENVIRONMENT_CHANNEL, id),
    exportEnvironment: (envId) => ipcRenderer.invoke(EXPORT_ENVIRONMENT_CHANNEL, envId),
    importEnvironment: () => ipcRenderer.invoke(IMPORT_ENVIRONMENT_CHANNEL),
    // ── Global variables ──────────────────────────────────────────────────────
    listGlobalVariables: () => ipcRenderer.invoke(LIST_GLOBAL_VARIABLES_CHANNEL),
    updateGlobalVariables: (variables) => ipcRenderer.invoke(UPDATE_GLOBAL_VARIABLES_CHANNEL, variables),
    // ── Import / export ──────────────────────────────────────────────────────
    importCurl: (cmd) => ipcRenderer.invoke(IMPORT_CURL_CHANNEL, cmd),
    exportCurl: (input) => ipcRenderer.invoke(EXPORT_CURL_CHANNEL, input),
    importOpenApi: () => ipcRenderer.invoke(IMPORT_OPENAPI_CHANNEL),
    // ── File picker ───────────────────────────────────────────────────────────
    pickFile: () => ipcRenderer.invoke(PICK_FILE_CHANNEL),
    // ── Collection runner ─────────────────────────────────────────────────────
    runCollection: (collectionId, envId) => ipcRenderer.invoke(RUN_COLLECTION_CHANNEL, collectionId, envId),
    // ── Auto-update ───────────────────────────────────────────────────────────
    checkForUpdate: () => ipcRenderer.invoke(CHECK_FOR_UPDATE_CHANNEL),
    onUpdateAvailable: (cb) => {
        const handler = (_e, version) => cb(version);
        ipcRenderer.on(UPDATE_AVAILABLE_CHANNEL, handler);
        return () => ipcRenderer.removeListener(UPDATE_AVAILABLE_CHANNEL, handler);
    },
    // ── Enterprise network support checks ───────────────────────────────────
    getNetworkSupport: () => ipcRenderer.invoke(GET_NETWORK_SUPPORT_CHANNEL),
};
contextBridge.exposeInMainWorld('wirecraft', wirecraftApi);
