export declare const EXECUTE_REQUEST_CHANNEL = "wirecraft:execute-request";
export declare const CANCEL_REQUEST_CHANNEL = "wirecraft:cancel-request";
export declare const LIST_COLLECTIONS_CHANNEL = "wirecraft:list-collections";
export declare const CREATE_COLLECTION_CHANNEL = "wirecraft:create-collection";
export declare const CREATE_FOLDER_CHANNEL = "wirecraft:create-folder";
export declare const RENAME_COLLECTION_CHANNEL = "wirecraft:rename-collection";
export declare const DELETE_COLLECTION_CHANNEL = "wirecraft:delete-collection";
export declare const UPDATE_COLLECTION_VARS_CHANNEL = "wirecraft:update-collection-vars";
export declare const LIST_SAVED_REQUESTS_CHANNEL = "wirecraft:list-saved-requests";
export declare const SAVE_REQUEST_CHANNEL = "wirecraft:save-request";
export declare const DELETE_SAVED_REQUEST_CHANNEL = "wirecraft:delete-saved-request";
export declare const SEARCH_REQUESTS_CHANNEL = "wirecraft:search-requests";
export declare const DUPLICATE_REQUEST_CHANNEL = "wirecraft:duplicate-request";
export declare const MOVE_REQUEST_CHANNEL = "wirecraft:move-request";
export declare const LIST_HISTORY_CHANNEL = "wirecraft:list-history";
export declare const LIST_HISTORY_PAGE_CHANNEL = "wirecraft:list-history-page";
export declare const DELETE_HISTORY_ENTRY_CHANNEL = "wirecraft:delete-history-entry";
export declare const CLEAR_HISTORY_CHANNEL = "wirecraft:clear-history";
export declare const LIST_ENVIRONMENTS_CHANNEL = "wirecraft:list-environments";
export declare const CREATE_ENVIRONMENT_CHANNEL = "wirecraft:create-environment";
export declare const UPDATE_ENVIRONMENT_CHANNEL = "wirecraft:update-environment";
export declare const DELETE_ENVIRONMENT_CHANNEL = "wirecraft:delete-environment";
export declare const EXPORT_ENVIRONMENT_CHANNEL = "wirecraft:export-environment";
export declare const IMPORT_ENVIRONMENT_CHANNEL = "wirecraft:import-environment";
export declare const LIST_GLOBAL_VARIABLES_CHANNEL = "wirecraft:list-global-variables";
export declare const UPDATE_GLOBAL_VARIABLES_CHANNEL = "wirecraft:update-global-variables";
export declare const IMPORT_CURL_CHANNEL = "wirecraft:import-curl";
export declare const EXPORT_CURL_CHANNEL = "wirecraft:export-curl";
export declare const IMPORT_OPENAPI_CHANNEL = "wirecraft:import-openapi";
export declare const PICK_FILE_CHANNEL = "wirecraft:pick-file";
export declare const RUN_COLLECTION_CHANNEL = "wirecraft:run-collection";
export declare const CHECK_FOR_UPDATE_CHANNEL = "wirecraft:check-for-update";
export declare const UPDATE_AVAILABLE_CHANNEL = "wirecraft:update-available";
export declare const GET_NETWORK_SUPPORT_CHANNEL = "wirecraft:get-network-support";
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
export interface AuthNone {
    type: 'none';
}
export interface AuthBearer {
    type: 'bearer';
    token: string;
}
export interface AuthBasic {
    type: 'basic';
    username: string;
    password: string;
}
export interface AuthApiKey {
    type: 'apikey';
    placement: 'header' | 'query';
    key: string;
    value: string;
}
export type AuthConfig = AuthNone | AuthBearer | AuthBasic | AuthApiKey;
export type BodyType = 'none' | 'json' | 'form' | 'raw' | 'multipart' | 'graphql';
export interface Environment {
    id: string;
    name: string;
    variables: KeyValueRow[];
}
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
declare global {
    interface Window {
        wirecraft: {
            executeRequest: (input: ExecuteRequestInput) => Promise<ExecuteRequestResult>;
            cancelRequest: (requestId: string) => void;
            listCollections: () => Promise<Collection[]>;
            createCollection: (name: string) => Promise<Collection>;
            createFolder: (name: string, parentId: string) => Promise<Collection>;
            renameCollection: (id: string, name: string) => Promise<void>;
            deleteCollection: (id: string) => Promise<void>;
            updateCollectionVars: (collectionId: string, variables: KeyValueRow[]) => Promise<void>;
            listSavedRequests: () => Promise<SavedRequest[]>;
            saveRequest: (req: Omit<SavedRequest, 'id' | 'createdAt' | 'updatedAt'> & {
                id?: string;
            }) => Promise<SavedRequest>;
            deleteSavedRequest: (id: string) => Promise<void>;
            searchRequests: (query: string) => Promise<SavedRequest[]>;
            duplicateRequest: (id: string) => Promise<SavedRequest>;
            moveRequest: (id: string, collectionId: string | null) => Promise<void>;
            listHistory: () => Promise<HistoryEntry[]>;
            listHistoryPage: (limit: number, offset: number) => Promise<HistoryPage>;
            deleteHistoryEntry: (id: string) => Promise<void>;
            clearHistory: () => Promise<void>;
            listEnvironments: () => Promise<Environment[]>;
            createEnvironment: (name: string) => Promise<Environment>;
            updateEnvironment: (env: Environment) => Promise<void>;
            deleteEnvironment: (id: string) => Promise<void>;
            exportEnvironment: (envId: string) => Promise<void>;
            importEnvironment: () => Promise<Environment | null>;
            listGlobalVariables: () => Promise<KeyValueRow[]>;
            updateGlobalVariables: (variables: KeyValueRow[]) => Promise<void>;
            importCurl: (curlCommand: string) => Promise<Partial<Omit<ExecuteRequestInput, 'requestId'>>>;
            exportCurl: (input: Omit<ExecuteRequestInput, 'requestId'>) => Promise<string>;
            importOpenApi: () => Promise<{
                collection: Collection;
                requests: SavedRequest[];
            } | null>;
            pickFile: () => Promise<string | null>;
            runCollection: (collectionId: string, envId: string | null) => Promise<CollectionRunResult[]>;
            checkForUpdate: () => Promise<void>;
            onUpdateAvailable: (cb: (version: string) => void) => (() => void);
            getNetworkSupport: () => Promise<NetworkSupportCheck[]>;
        };
    }
}
export {};
