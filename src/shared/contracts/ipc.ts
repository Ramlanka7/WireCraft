// ─── IPC channels ─────────────────────────────────────────────────────────────

export const EXECUTE_REQUEST_CHANNEL = 'wirecraft:execute-request';
export const CANCEL_REQUEST_CHANNEL  = 'wirecraft:cancel-request';

export const LIST_COLLECTIONS_CHANNEL      = 'wirecraft:list-collections';
export const CREATE_COLLECTION_CHANNEL     = 'wirecraft:create-collection';
export const CREATE_FOLDER_CHANNEL         = 'wirecraft:create-folder';
export const RENAME_COLLECTION_CHANNEL     = 'wirecraft:rename-collection';
export const DELETE_COLLECTION_CHANNEL     = 'wirecraft:delete-collection';
export const UPDATE_COLLECTION_VARS_CHANNEL = 'wirecraft:update-collection-vars';

export const LIST_SAVED_REQUESTS_CHANNEL  = 'wirecraft:list-saved-requests';
export const SAVE_REQUEST_CHANNEL         = 'wirecraft:save-request';
export const DELETE_SAVED_REQUEST_CHANNEL = 'wirecraft:delete-saved-request';
export const SEARCH_REQUESTS_CHANNEL      = 'wirecraft:search-requests';
export const DUPLICATE_REQUEST_CHANNEL    = 'wirecraft:duplicate-request';
export const MOVE_REQUEST_CHANNEL         = 'wirecraft:move-request';

export const LIST_HISTORY_CHANNEL         = 'wirecraft:list-history';
export const LIST_HISTORY_PAGE_CHANNEL    = 'wirecraft:list-history-page';
export const DELETE_HISTORY_ENTRY_CHANNEL = 'wirecraft:delete-history-entry';
export const CLEAR_HISTORY_CHANNEL        = 'wirecraft:clear-history';

export const LIST_ENVIRONMENTS_CHANNEL   = 'wirecraft:list-environments';
export const CREATE_ENVIRONMENT_CHANNEL  = 'wirecraft:create-environment';
export const UPDATE_ENVIRONMENT_CHANNEL  = 'wirecraft:update-environment';
export const DELETE_ENVIRONMENT_CHANNEL  = 'wirecraft:delete-environment';
export const EXPORT_ENVIRONMENT_CHANNEL  = 'wirecraft:export-environment';
export const IMPORT_ENVIRONMENT_CHANNEL  = 'wirecraft:import-environment';

export const LIST_GLOBAL_VARIABLES_CHANNEL   = 'wirecraft:list-global-variables';
export const UPDATE_GLOBAL_VARIABLES_CHANNEL = 'wirecraft:update-global-variables';

export const IMPORT_CURL_CHANNEL    = 'wirecraft:import-curl';
export const EXPORT_CURL_CHANNEL    = 'wirecraft:export-curl';
export const IMPORT_OPENAPI_CHANNEL = 'wirecraft:import-openapi';

export const PICK_FILE_CHANNEL        = 'wirecraft:pick-file';
export const RUN_COLLECTION_CHANNEL   = 'wirecraft:run-collection';
export const CHECK_FOR_UPDATE_CHANNEL = 'wirecraft:check-for-update';
export const UPDATE_AVAILABLE_CHANNEL = 'wirecraft:update-available';
export const GET_NETWORK_SUPPORT_CHANNEL = 'wirecraft:get-network-support';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS' | 'TRACE';

/** Sub-mode for the "raw" body type — controls the Content-Type preset. */
export type RawBodyMode = 'text' | 'json' | 'xml' | 'html' | 'javascript';

/** Code-generation output targets. */
export type CodeGenTarget = 'curl' | 'fetch' | 'axios' | 'python-requests';

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  /** For multipart form fields only: 'text' (default) or 'file'. */
  fieldType?: 'text' | 'file';
  /** Absolute file path — populated when fieldType === 'file'. */
  filePath?: string;
  /** Override filename sent in the Content-Disposition header. */
  fileName?: string;
  /** Override MIME type of the uploaded file. */
  fileContentType?: string;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface AuthNone   { type: 'none' }
export interface AuthBearer { type: 'bearer'; token: string }
export interface AuthBasic  { type: 'basic'; username: string; password: string }
export interface AuthApiKey {
  type: 'apikey';
  placement: 'header' | 'query';
  key: string;
  value: string;
}
export type AuthConfig = AuthNone | AuthBearer | AuthBasic | AuthApiKey;

// ─── Body ─────────────────────────────────────────────────────────────────────

export type BodyType = 'none' | 'json' | 'form' | 'raw' | 'multipart' | 'graphql';

// ─── Environment ──────────────────────────────────────────────────────────────

export interface Environment {
  id: string;
  name: string;
  variables: KeyValueRow[];
}

// ─── Request ──────────────────────────────────────────────────────────────────

export interface ExecuteRequestInput {
  requestId: string;
  method: HttpMethod;
  url: string;
  headers: KeyValueRow[];
  queryParams: KeyValueRow[];
  auth: AuthConfig;
  bodyType: BodyType;
  body: string;
  formFields: KeyValueRow[];
  timeoutMs: number;
  rawBodyMode?: RawBodyMode;
  sslVerify?: boolean;
  followRedirects?: boolean;
  graphqlVariables?: string;
  preRequestScript?: string;
  postResponseScript?: string;
}

export interface ResponseMetric {
  label: string;
  value: string;
}

export interface ExecuteRequestResult {
  ok: boolean;
  status: number;
  statusText: string;
  url: string;
  headers: Array<[string, string]>;
  body: string;
  /** True when the response body exceeded 512 KB and was truncated. */
  truncated: boolean;
  metrics: ResponseMetric[];
  /** P3: ordered list of URLs followed during redirect chain. */
  redirectChain?: string[];
}

export interface Collection {
  id: string;
  name: string;
  /** Folder nesting — null means top-level. */
  parentId: string | null;
  /** Collection-scoped variables (resolved after global, before env). */
  variables: KeyValueRow[];
  createdAt: number;
}

export interface SavedRequest {
  id: string;
  name: string;
  collectionId: string | null;
  request: Omit<ExecuteRequestInput, 'requestId'>;
  createdAt: number;
  updatedAt: number;
}

export interface HistoryEntry {
  id: string;
  request: Omit<ExecuteRequestInput, 'requestId'>;
  response: ExecuteRequestResult;
  sentAt: number;
}

export interface HistoryPage {
  entries: HistoryEntry[];
  total: number;
  hasMore: boolean;
}

export interface CollectionRunResult {
  savedRequestId: string;
  name: string;
  response: ExecuteRequestResult | null;
  error?: string;
}

export type SupportStatus = 'supported' | 'partial' | 'unsupported';

export interface NetworkSupportCheck {
  feature: 'proxy' | 'pac' | 'ntlm-kerberos' | 'mtls' | 'custom-ca';
  status: SupportStatus;
  notes: string;
}

// ─── Window augmentation ──────────────────────────────────────────────────────

declare global {
  interface Window {
    wirecraft: {
      // HTTP execution
      executeRequest: (input: ExecuteRequestInput) => Promise<ExecuteRequestResult>;
      cancelRequest: (requestId: string) => void;
      // Collections
      listCollections: () => Promise<Collection[]>;
      createCollection: (name: string) => Promise<Collection>;
      createFolder: (name: string, parentId: string) => Promise<Collection>;
      renameCollection: (id: string, name: string) => Promise<void>;
      deleteCollection: (id: string) => Promise<void>;
      updateCollectionVars: (collectionId: string, variables: KeyValueRow[]) => Promise<void>;
      // Saved requests
      listSavedRequests: () => Promise<SavedRequest[]>;
      saveRequest: (req: Omit<SavedRequest, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<SavedRequest>;
      deleteSavedRequest: (id: string) => Promise<void>;
      searchRequests: (query: string) => Promise<SavedRequest[]>;
      duplicateRequest: (id: string) => Promise<SavedRequest>;
      moveRequest: (id: string, collectionId: string | null) => Promise<void>;
      // History
      listHistory: () => Promise<HistoryEntry[]>;
      listHistoryPage: (limit: number, offset: number) => Promise<HistoryPage>;
      deleteHistoryEntry: (id: string) => Promise<void>;
      clearHistory: () => Promise<void>;
      // Environments (persisted)
      listEnvironments: () => Promise<Environment[]>;
      createEnvironment: (name: string) => Promise<Environment>;
      updateEnvironment: (env: Environment) => Promise<void>;
      deleteEnvironment: (id: string) => Promise<void>;
      exportEnvironment: (envId: string) => Promise<void>;
      importEnvironment: () => Promise<Environment | null>;
      // Global variables
      listGlobalVariables: () => Promise<KeyValueRow[]>;
      updateGlobalVariables: (variables: KeyValueRow[]) => Promise<void>;
      // Import / export
      importCurl: (curlCommand: string) => Promise<Partial<Omit<ExecuteRequestInput, 'requestId'>>>;
      exportCurl: (input: Omit<ExecuteRequestInput, 'requestId'>) => Promise<string>;
      importOpenApi: () => Promise<{ collection: Collection; requests: SavedRequest[] } | null>;
      // File picker
      pickFile: () => Promise<string | null>;
      // Collection runner
      runCollection: (collectionId: string, envId: string | null) => Promise<CollectionRunResult[]>;
      // Auto-update
      checkForUpdate: () => Promise<void>;
      onUpdateAvailable: (cb: (version: string) => void) => (() => void);
      // Enterprise network support checks
      getNetworkSupport: () => Promise<NetworkSupportCheck[]>;
    };
  }
}

export {};