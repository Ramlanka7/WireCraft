import { create } from 'zustand';
import type {
  AuthConfig,
  BodyType,
  Collection,
  Environment,
  ExecuteRequestInput,
  ExecuteRequestResult,
  HistoryEntry,
  HttpMethod,
  KeyValueRow,
  RawBodyMode,
  SavedRequest,
} from '../../shared/contracts/ipc';

export type DraftRequest = Omit<ExecuteRequestInput, 'requestId'>;

export interface Tab {
  id: string;
  label: string;
  savedRequestId?: string;
  request: DraftRequest;
  response: ExecuteRequestResult | null;
  isSending: boolean;
}

export const createRow = (key = '', value = ''): KeyValueRow => ({
  id: crypto.randomUUID(),
  key,
  value,
  enabled: true,
});

export const createBlankRequest = (): DraftRequest => ({
  method: 'GET' as HttpMethod,
  url: '',
  headers: [createRow('Accept', 'application/json')],
  queryParams: [createRow()],
  auth: { type: 'none' } as AuthConfig,
  bodyType: 'none' as BodyType,
  rawBodyMode: 'text' as RawBodyMode,
  body: '',
  formFields: [createRow()],
  timeoutMs: 30000,
  sslVerify: true,
  followRedirects: true,
  graphqlVariables: '',
  preRequestScript: '',
  postResponseScript: '',
});

// ── Tab persistence ────────────────────────────────────────────────────────
const TABS_KEY = 'wirecraft:tabs';
const ACTIVE_TAB_KEY = 'wirecraft:activeTabId';

/** Debounce handle so rapid state mutations don't hammer localStorage. */
let _persistDebounce: ReturnType<typeof setTimeout> | null = null;

function persistTabs(tabs: Tab[], activeTabId: string) {
  if (_persistDebounce !== null) clearTimeout(_persistDebounce);
  _persistDebounce = setTimeout(() => {
    _persistDebounce = null;
    try {
      // Strip response payloads to keep localStorage lean
      const slim = tabs.map((t) => ({ ...t, response: null }));
      localStorage.setItem(TABS_KEY, JSON.stringify(slim));
      localStorage.setItem(ACTIVE_TAB_KEY, activeTabId);
    } catch (err) {
      // localStorage quota exceeded — warn so it's visible in devtools
      console.warn(
        '[WireCraft] localStorage quota exceeded — open tab state could not be persisted. ' +
        'Close unused tabs or clear browser storage to restore persistence.',
        err,
      );
    }
  }, 300);
}

function restoreTabs(): { tabs: Tab[]; activeTabId: string } | null {
  try {
    const raw = localStorage.getItem(TABS_KEY);
    const aid = localStorage.getItem(ACTIVE_TAB_KEY);
    if (!raw) return null;
    const tabs: Tab[] = JSON.parse(raw);
    if (!Array.isArray(tabs) || tabs.length === 0) return null;
    return { tabs, activeTabId: aid ?? tabs[tabs.length - 1]!.id };
  } catch {
    return null;
  }
}

const makeTab = (label = 'New Request', request = createBlankRequest(), savedRequestId?: string): Tab => ({
  id: crypto.randomUUID(),
  label,
  savedRequestId,
  request,
  response: null,
  isSending: false,
});

interface AppState {
  tabs: Tab[];
  activeTabId: string;
  collections: Collection[];
  savedRequests: SavedRequest[];
  history: HistoryEntry[];
  environments: Environment[];
  activeEnvId: string | null;
  globalVars: KeyValueRow[];

  addTab: (label?: string, request?: DraftRequest, savedRequestId?: string) => void;
  closeTab: (id: string) => void;
  setActiveTabId: (id: string) => void;
  patchTab: (id: string, patch: Partial<Omit<Tab, 'id'>>) => void;
  setCollections: (cols: Collection[]) => void;
  setSavedRequests: (reqs: SavedRequest[]) => void;
  setHistory: (entries: HistoryEntry[]) => void;
  setEnvironments: (environments: Environment[]) => void;
  setActiveEnvId: (id: string | null) => void;
  setGlobalVars: (vars: KeyValueRow[]) => void;
}

const restored = restoreTabs();
const firstTab = makeTab();

export const useAppStore = create<AppState>((set) => ({
  tabs: restored?.tabs ?? [firstTab],
  activeTabId: restored?.activeTabId ?? firstTab.id,
  collections: [],
  savedRequests: [],
  history: [],
  environments: [],
  activeEnvId: null,
  globalVars: [],

  addTab: (label, request, savedRequestId) => {
    const tab = makeTab(label, request, savedRequestId);
    set((s) => {
      const tabs = [...s.tabs, tab];
      persistTabs(tabs, tab.id);
      return { tabs, activeTabId: tab.id };
    });
  },

  closeTab: (id) =>
    set((s) => {
      const next = s.tabs.filter((t) => t.id !== id);
      if (next.length === 0) {
        const fresh = makeTab();
        persistTabs([fresh], fresh.id);
        return { tabs: [fresh], activeTabId: fresh.id };
      }
      const newActiveId = id === s.activeTabId ? next[next.length - 1]!.id : s.activeTabId;
      persistTabs(next, newActiveId);
      return { tabs: next, activeTabId: newActiveId };
    }),

  setActiveTabId: (activeTabId) =>
    set((s) => {
      persistTabs(s.tabs, activeTabId);
      return { activeTabId };
    }),

  patchTab: (id, patch) =>
    set((s) => {
      const tabs = s.tabs.map((t) => (t.id === id ? { ...t, ...patch } : t));
      persistTabs(tabs, s.activeTabId);
      return { tabs };
    }),

  setCollections: (collections) => set({ collections }),
  setSavedRequests: (savedRequests) => set({ savedRequests }),
  setHistory: (history) => set({ history }),
  setEnvironments: (environments) => set({ environments }),
  setActiveEnvId: (activeEnvId) => set({ activeEnvId }),
  setGlobalVars: (globalVars) => set({ globalVars }),
}));

