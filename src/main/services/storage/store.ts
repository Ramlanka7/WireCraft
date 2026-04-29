// Re-exports the SQLite-backed implementations so electron/main.ts
// doesn't need to know where the DB layer lives.
export {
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
  clearHistory,
} from '../db/requestRepository.js';

// electron/main.ts calls this function as `appendHistory`
export { addHistoryEntry as appendHistory } from '../db/requestRepository.js';
