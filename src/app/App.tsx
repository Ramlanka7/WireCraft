import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Highlight, themes } from "prism-react-renderer";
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
} from "../shared/contracts/ipc";
import { createRow, createBlankRequest, useAppStore, type Tab } from "./store/requestStore";
import { HistorySidebar } from "./components/HistorySidebar";
import { SaveDialog } from "./components/SaveDialog";

// ─── Constants & helpers ─────────────────────────────────────────────────────

const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "TRACE"];

const formatBody = (body: string, headers: Array<[string, string]>) => {
  const ct = headers.find(([n]) => n.toLowerCase() === "content-type")?.[1] ?? "";
  if (!ct.includes("application/json")) return body;
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
};

const formatTime = (ts: number) =>
  new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const withRequestDefaults = (
  req: Partial<Omit<ExecuteRequestInput, "requestId">>,
): Omit<ExecuteRequestInput, "requestId"> => ({
  method: "GET",
  url: "",
  headers: [],
  queryParams: [],
  auth: { type: "none" },
  bodyType: "none",
  body: "",
  formFields: [],
  timeoutMs: 30000,
  sslVerify: true,
  followRedirects: true,
  graphqlVariables: "",
  preRequestScript: "",
  postResponseScript: "",
  ...req,
});

// ─── Variable interpolation ───────────────────────────────────────────────────

const interpolate = (text: string, vars: Record<string, string>): string =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? `{{${key}}}`);

const buildVarMap = (env: Environment | undefined, globalVars: KeyValueRow[] = []): Record<string, string> => {
  const global = Object.fromEntries(
    globalVars.filter((v) => v.enabled && v.key.trim()).map((v) => [v.key, v.value]),
  );
  if (!env) return global;
  const envVars = Object.fromEntries(
    env.variables.filter((v) => v.enabled && v.key.trim()).map((v) => [v.key, v.value]),
  );
  // env vars take precedence over global vars
  return { ...global, ...envVars };
};

const interpolateRequest = (
  input: ExecuteRequestInput,
  vars: Record<string, string>,
): ExecuteRequestInput => ({
  ...input,
  url: interpolate(input.url, vars),
  headers: input.headers.map((r) => ({ ...r, value: interpolate(r.value, vars) })),
  queryParams: input.queryParams.map((r) => ({ ...r, value: interpolate(r.value, vars) })),
  body: interpolate(input.body, vars),
  formFields: input.formFields.map((r) => ({ ...r, value: interpolate(r.value, vars) })),
});

// ─── Types ────────────────────────────────────────────────────────────────────

const detectLanguage = (responseHeaders: Array<[string, string]>): string => {
  const ct = responseHeaders.find(([n]) => n.toLowerCase() === "content-type")?.[1] ?? "";
  if (ct.includes("json")) return "json";
  if (ct.includes("xml") || ct.includes("html")) return "markup";
  return "text";
};

const HISTORY_PAGE_SIZE = 50;

const normalizeHistory = (entries: HistoryEntry[]) =>
  entries.map((entry) => ({
    ...entry,
    request: withRequestDefaults(entry.request),
  }));

type SidebarView = "collections" | "history" | "environments";
type RequestEditorTab = "params" | "headers" | "auth" | "body" | "scripts";
type ResponseTab = "body" | "headers" | "metrics";

// ─── EditableTable ────────────────────────────────────────────────────────────

interface EditableTableProps {
  rows: KeyValueRow[];
  onChange: (rows: KeyValueRow[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
}

const EditableTable = ({
  rows,
  onChange,
  keyPlaceholder = "Key",
  valuePlaceholder = "Value",
}: EditableTableProps) => {
  const updateRow = (id: string, patch: Partial<KeyValueRow>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <div className="kv-editor">
      <div className="editable-grid">
        {rows.map((row) => (
          <div className="editable-grid-row" key={row.id}>
            <label className="toggle-field">
              <input
                checked={row.enabled}
                type="checkbox"
                onChange={(e) => updateRow(row.id, { enabled: e.target.checked })}
              />
            </label>
            <input
              className="inline-input"
              placeholder={keyPlaceholder}
              value={row.key}
              onChange={(e) => updateRow(row.id, { key: e.target.value })}
            />
            <input
              className="inline-input"
              placeholder={valuePlaceholder}
              value={row.value}
              onChange={(e) => updateRow(row.id, { value: e.target.value })}
            />
            <button
              className="icon-button icon-button--danger"
              type="button"
              aria-label="Remove row"
              onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <button
        className="ghost-button ghost-button--sm"
        type="button"
        onClick={() => onChange([...rows, createRow()])}
      >
        + Add row
      </button>
    </div>
  );
};

// ─── AuthPanel ────────────────────────────────────────────────────────────────

interface AuthPanelProps {
  auth: AuthConfig;
  onChange: (auth: AuthConfig) => void;
}

const AUTH_TYPES = [
  { value: "none",   label: "None" },
  { value: "bearer", label: "Bearer Token" },
  { value: "basic",  label: "Basic" },
  { value: "apikey", label: "API Key" },
] as const;

const AuthPanel = ({ auth, onChange }: AuthPanelProps) => (
  <div className="auth-panel">
    <div className="auth-type-tabs">
      {AUTH_TYPES.map(({ value, label }) => (
        <button
          key={value}
          className={`auth-type-btn${auth.type === value ? " auth-type-btn--active" : ""}`}
          type="button"
          onClick={() => {
            if (value === "none") onChange({ type: "none" });
            else if (value === "bearer")
              onChange({ type: "bearer", token: auth.type === "bearer" ? auth.token : "" });
            else if (value === "basic")
              onChange({
                type: "basic",
                username: auth.type === "basic" ? auth.username : "",
                password: auth.type === "basic" ? auth.password : "",
              });
            else if (value === "apikey")
              onChange({
                type: "apikey",
                placement: auth.type === "apikey" ? auth.placement : "header",
                key: auth.type === "apikey" ? auth.key : "",
                value: auth.type === "apikey" ? auth.value : "",
              });
          }}
        >
          {label}
        </button>
      ))}
    </div>

    {auth.type === "none" && (
      <p className="auth-empty-msg">No authentication will be applied to this request.</p>
    )}

    {auth.type === "bearer" && (
      <div className="auth-form">
        <label className="auth-label">Token</label>
        <input
          className="inline-input"
          placeholder="eyJhbGci…"
          value={auth.token}
          onChange={(e) => onChange({ ...auth, token: e.target.value })}
        />
        <p className="auth-hint">
          Added as: <code>Authorization: Bearer &lt;token&gt;</code>
        </p>
      </div>
    )}

    {auth.type === "basic" && (
      <div className="auth-form">
        <label className="auth-label">Username</label>
        <input
          className="inline-input"
          placeholder="username"
          value={auth.username}
          onChange={(e) => onChange({ ...auth, username: e.target.value })}
        />
        <label className="auth-label">Password</label>
        <input
          className="inline-input"
          type="password"
          placeholder="••••••••"
          value={auth.password}
          onChange={(e) => onChange({ ...auth, password: e.target.value })}
        />
        <p className="auth-hint">
          Base64-encoded as: <code>Authorization: Basic &lt;credentials&gt;</code>
        </p>
      </div>
    )}

    {auth.type === "apikey" && (
      <div className="auth-form">
        <div className="auth-row">
          <div className="auth-form-group">
            <label className="auth-label">Key</label>
            <input
              className="inline-input"
              placeholder="X-API-Key"
              value={auth.key}
              onChange={(e) => onChange({ ...auth, key: e.target.value })}
            />
          </div>
          <div className="auth-form-group">
            <label className="auth-label">Value</label>
            <input
              className="inline-input"
              placeholder="your-api-key"
              value={auth.value}
              onChange={(e) => onChange({ ...auth, value: e.target.value })}
            />
          </div>
        </div>
        <div className="auth-form-group">
          <label className="auth-label">Add to</label>
          <div className="auth-placement-tabs">
            <button
              className={`auth-type-btn${auth.placement === "header" ? " auth-type-btn--active" : ""}`}
              onClick={() => onChange({ ...auth, placement: "header" })}
              type="button"
            >
              Header
            </button>
            <button
              className={`auth-type-btn${auth.placement === "query" ? " auth-type-btn--active" : ""}`}
              onClick={() => onChange({ ...auth, placement: "query" })}
              type="button"
            >
              Query Param
            </button>
          </div>
        </div>
      </div>
    )}
  </div>
);

// ─── BodyPanel ────────────────────────────────────────────────────────────────

type BodyPanelPatch = Partial<Pick<ExecuteRequestInput, "bodyType" | "body" | "formFields" | "graphqlVariables" | "rawBodyMode">>;

interface BodyPanelProps {
  bodyType: BodyType;
  body: string;
  formFields: KeyValueRow[];
  graphqlVariables?: string;
  rawBodyMode?: RawBodyMode;
  onChange: (patch: BodyPanelPatch) => void;
}

const BODY_TYPES: { value: BodyType; label: string }[] = [
  { value: "none",      label: "None" },
  { value: "json",      label: "JSON" },
  { value: "form",      label: "Form" },
  { value: "multipart", label: "Multipart" },
  { value: "raw",       label: "Raw" },
  { value: "graphql",   label: "GraphQL" },
];

const RAW_MODES: { value: RawBodyMode; label: string }[] = [
  { value: "text",       label: "Text" },
  { value: "json",       label: "JSON" },
  { value: "xml",        label: "XML" },
  { value: "html",       label: "HTML" },
  { value: "javascript", label: "JS" },
];

const BodyPanel = ({ bodyType, body, formFields, graphqlVariables = "", rawBodyMode = "text", onChange }: BodyPanelProps) => (
  <div className="body-panel">
    <div className="seg-bar seg-bar--sm">
      {BODY_TYPES.map(({ value, label }) => (
        <button
          key={value}
          className={`seg-btn${bodyType === value ? " seg-btn--active" : ""}`}
          onClick={() => onChange({ bodyType: value })}
          type="button"
          aria-pressed={bodyType === value}
        >
          {label}
        </button>
      ))}
    </div>

    {bodyType === "none" && (
      <p className="body-empty-msg">No body will be sent with this request.</p>
    )}

    {(bodyType === "json" || bodyType === "raw") && (
      <>
        {bodyType === "raw" && (
          <div className="seg-bar seg-bar--xs" style={{ marginBottom: 4 }}>
            {RAW_MODES.map(({ value, label }) => (
              <button
                key={value}
                className={`seg-btn${rawBodyMode === value ? " seg-btn--active" : ""}`}
                onClick={() => onChange({ rawBodyMode: value })}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <textarea
          className="body-editor body-editor--flex"
          aria-label={`${bodyType === "raw" ? rawBodyMode : bodyType} body editor`}
          onChange={(e) => onChange({ body: e.target.value })}
          placeholder={bodyType === "json" ? '{\n  "key": "value"\n}' : "Enter raw body…"}
          spellCheck={false}
          value={body}
        />
      </>
    )}

    {(bodyType === "form" || bodyType === "multipart") && (
      <EditableTable
        rows={formFields}
        onChange={(newFields) => onChange({ formFields: newFields })}
        keyPlaceholder="Field name"
        valuePlaceholder="Value"
      />
    )}

    {bodyType === "graphql" && (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        <label className="auth-label">Query</label>
        <textarea
          className="body-editor"
          style={{ flex: 2, minHeight: 100 }}
          aria-label="GraphQL query editor"
          onChange={(e) => onChange({ body: e.target.value })}
          placeholder={"query {\n  user(id: \"1\") {\n    name\n  }\n}"}
          spellCheck={false}
          value={body}
        />
        <label className="auth-label">Variables (JSON)</label>
        <textarea
          className="body-editor"
          style={{ flex: 1, minHeight: 60 }}
          aria-label="GraphQL variables editor"
          onChange={(e) => onChange({ graphqlVariables: e.target.value })}
          placeholder='{"id": "1"}'
          spellCheck={false}
          value={graphqlVariables}
        />
      </div>
    )}
  </div>
);

// ─── SyntaxHighlight ─────────────────────────────────────────────────────────

interface SyntaxHighlightProps {
  code: string;
  language: string;
}

const SyntaxHighlight = ({ code, language }: SyntaxHighlightProps) => {
  if (!code) {
    return <pre className="response-pre response-pre--body">Response body will appear here.</pre>;
  }

  if (language === "text") {
    return <pre className="response-pre response-pre--body">{code}</pre>;
  }

  return (
    <Highlight theme={themes.nightOwl} code={code} language={language as "json" | "markup"}>
      {({ tokens, getLineProps, getTokenProps, style }) => (
        <pre
          className="response-pre response-pre--body"
          style={{ ...style, background: "rgba(2, 6, 23, 0.86)", margin: 0, borderRadius: "16px" }}
        >
          {tokens.map((line, i) => (
            <div key={i} {...getLineProps({ line })}>
              {line.map((token, key) => (
                <span key={key} {...getTokenProps({ token })} />
              ))}
            </div>
          ))}
        </pre>
      )}
    </Highlight>
  );
};

// ─── EnvironmentManager ───────────────────────────────────────────────────────

interface EnvManagerProps {
  environments: Environment[];
  activeEnvId: string | null;
  onActiveChange: (id: string | null) => void;
  onEnvsChange: (envs: Environment[]) => void;
  globalVars: KeyValueRow[];
  onGlobalVarsChange: (vars: KeyValueRow[]) => void;
}

const EnvironmentManager = ({
  environments,
  activeEnvId,
  onActiveChange,
  onEnvsChange,
  globalVars,
  onGlobalVarsChange,
}: EnvManagerProps) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showGlobal, setShowGlobal] = useState(false);
  const [newName, setNewName] = useState("");

  const addEnv = async () => {
    const name = newName.trim();
    if (!name) return;
    const env = await window.wirecraft.createEnvironment(name);
    onEnvsChange([...environments, env]);
    setNewName("");
    setExpandedId(env.id);
  };

  const removeEnv = async (id: string) => {
    await window.wirecraft.deleteEnvironment(id);
    onEnvsChange(environments.filter((e) => e.id !== id));
    if (activeEnvId === id) onActiveChange(null);
    if (expandedId === id) setExpandedId(null);
  };

  const updateEnv = async (updated: Environment) => {
    onEnvsChange(environments.map((e) => (e.id === updated.id ? updated : e)));
    await window.wirecraft.updateEnvironment(updated);
  };

  return (
    <div className="env-manager">
      <select
        className="env-select"
        aria-label="Active environment"
        value={activeEnvId ?? ""}
        onChange={(e) => onActiveChange(e.target.value || null)}
      >
        <option value="">No environment</option>
        {environments.map((env) => (
          <option key={env.id} value={env.id}>
            {env.name}
          </option>
        ))}
      </select>

      <div style={{ display: "flex", gap: 4, marginBottom: 4 }}>
        <button className="ghost-button ghost-button--sm" style={{ flex: 1 }} type="button" onClick={() => void handleImportEnv()}>
          Import env
        </button>
      </div>

      {environments.map((env) => (
        <div className="env-item" key={env.id}>
          <div className="env-item-header">
            <button
              className={`env-item-toggle${expandedId === env.id ? " env-item-toggle--open" : ""}`}
              onClick={() => setExpandedId(expandedId === env.id ? null : env.id)}
              type="button"
              aria-expanded={expandedId === env.id}
            >
              <span>{env.name}</span>
              <span className="env-chevron" aria-hidden="true">{expandedId === env.id ? "▲" : "▼"}</span>
            </button>
            <button
              className="icon-button"
              onClick={() => void handleExportEnv(env)}
              title={`Export environment ${env.name}`}
              aria-label={`Export environment ${env.name}`}
              type="button"
            >
              ↑
            </button>
            <button
              className="icon-button icon-button--danger"
              onClick={() => void removeEnv(env.id)}
              title={`Delete environment ${env.name}`}
              aria-label={`Delete environment ${env.name}`}
              type="button"
            >
              ✕
            </button>
          </div>
          {expandedId === env.id && (
            <div className="env-vars">
              <EditableTable
                rows={env.variables}
                onChange={(variables) => void updateEnv({ ...env, variables })}
                keyPlaceholder="Variable"
                valuePlaceholder="Value"
              />
            </div>
          )}
        </div>
      ))}

      <div className="env-add-row">
        <input
          className="inline-input inline-input--sm"
          placeholder="New environment…"
          value={newName}
          aria-label="New environment name"
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void addEnv()}
        />
        <button className="ghost-button ghost-button--sm" onClick={() => void addEnv()} type="button">
          Add
        </button>
      </div>

      {/* Global variables section */}
      <div className="env-item" style={{ marginTop: 8 }}>
        <div className="env-item-header">
          <button
            className={`env-item-toggle${showGlobal ? " env-item-toggle--open" : ""}`}
            onClick={() => setShowGlobal(!showGlobal)}
            type="button"
            aria-expanded={showGlobal}
          >
            <span>Global Variables</span>
            <span className="env-chevron" aria-hidden="true">{showGlobal ? "▲" : "▼"}</span>
          </button>
        </div>
        {showGlobal && (
          <div className="env-vars">
            <EditableTable
              rows={globalVars}
              onChange={(vars) => void handleSaveGlobalVars(vars)}
              keyPlaceholder="Variable"
              valuePlaceholder="Value"
            />
          </div>
        )}
      </div>
    </div>
  );
};

// ─── Main App ─────────────────────────────────────────────────────────────────

export const App = () => {
  // ── Store ────────────────────────────────────────────────────────────────
  const {
    tabs,
    activeTabId,
    collections,
    savedRequests,
    history,
    environments,
    activeEnvId,
    globalVars,
    addTab,
    closeTab,
    setActiveTabId,
    patchTab,
    setCollections,
    setSavedRequests,
    setHistory,
    setEnvironments,
    setActiveEnvId,
    setGlobalVars,
  } = useAppStore();

  // ── Local UI state ────────────────────────────────────────────────────────
  const [sidebarView, setSidebarView] = useState<SidebarView>("collections");
  const [newCollectionName, setNewCollectionName] = useState("");
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [requestEditorTab, setRequestEditorTab] = useState<RequestEditorTab>("params");
  const [responseTab, setResponseTab] = useState<ResponseTab>("body");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SavedRequest[] | null>(null);
  const [curlInput, setCurlInput] = useState("");
  const [showCurlImport, setShowCurlImport] = useState(false);
  const [updateBanner, setUpdateBanner] = useState<string | null>(null);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Derived
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0]!;

  const prettyBody = useMemo(() => {
    if (!activeTab.response) return "";
    return formatBody(activeTab.response.body, activeTab.response.headers);
  }, [activeTab.response]);

  const responseLanguage = useMemo(
    () => (activeTab.response ? detectLanguage(activeTab.response.headers) : "text"),
    [activeTab.response],
  );

  const loadHistoryPage = useCallback(
    async (reset = false) => {
      if (isLoadingHistory) return;

      setIsLoadingHistory(true);
      try {
        const offset = reset ? 0 : historyOffset;
        const page = await window.wirecraft.listHistoryPage(HISTORY_PAGE_SIZE, offset);
        const normalized = normalizeHistory(page.entries);

        setHistory(reset ? normalized : [...history, ...normalized]);
        setHistoryTotal(page.total);
        setHistoryHasMore(page.hasMore);
        setHistoryOffset(offset + normalized.length);
      } finally {
        setIsLoadingHistory(false);
      }
    },
    [history, historyOffset, isLoadingHistory, setHistory],
  );

  // ── Load persistent data on mount ────────────────────────────────────────
  useEffect(() => {
    void Promise.all([
      window.wirecraft.listCollections(),
      window.wirecraft.listSavedRequests(),
      window.wirecraft.listEnvironments(),
      window.wirecraft.listHistoryPage(HISTORY_PAGE_SIZE, 0),
      window.wirecraft.listGlobalVariables(),
    ]).then(([loadedCollections, reqs, loadedEnvironments, historyPage, gVars]) => {
      setCollections(loadedCollections);
      setSavedRequests(reqs.map((r) => ({ ...r, request: withRequestDefaults(r.request) })));
      setEnvironments(loadedEnvironments);
      setHistory(normalizeHistory(historyPage.entries));
      setHistoryTotal(historyPage.total);
      setHistoryHasMore(historyPage.hasMore);
      setHistoryOffset(historyPage.entries.length);
      setGlobalVars(gVars);
    });

    void window.wirecraft.checkForUpdate().catch(() => undefined);

    // Auto-update notification
    const unsubUpdate = window.wirecraft.onUpdateAvailable((version) => {
      setUpdateBanner(`Update ${version} available — restart to apply.`);
    });
    return unsubUpdate;
  }, []);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      if (e.key === "Enter") {
        e.preventDefault();
        if (!activeTab.isSending) void sendRequest();
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        setShowSaveDialog(true);
      } else if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        addTab();
      } else if (e.key === "w" || e.key === "W") {
        e.preventDefault();
        closeTab(activeTabId);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab.isSending, activeTabId]);

  // ── Tab helpers ──────────────────────────────────────────────────────────
  const patchActiveTab = useCallback(
    (patch: Partial<Omit<Tab, "id">>) => patchTab(activeTabId, patch),
    [patchTab, activeTabId],
  );

  const patchRequest = useCallback(
    (patch: Partial<Omit<ExecuteRequestInput, "requestId">>) =>
      patchActiveTab({ request: { ...activeTab.request, ...patch } }),
    [patchActiveTab, activeTab.request],
  );

  // ── Send / Cancel ────────────────────────────────────────────────────────
  const requestIdRef = useRef<string | null>(null);

  const sendRequest = async () => {
    const reqId = crypto.randomUUID();
    requestIdRef.current = reqId;
    patchActiveTab({ isSending: true, response: null });

    try {
      const vars = buildVarMap(environments.find((e) => e.id === activeEnvId), globalVars);
      // Only interpolate variables — auth and body-type expansion happen in main process
      const prepared: ExecuteRequestInput = interpolateRequest(
        { ...activeTab.request, requestId: reqId },
        vars,
      );
      const result = await window.wirecraft.executeRequest(prepared);
      patchActiveTab({ response: result });
      setResponseTab("body");
      void loadHistoryPage(true);
    } finally {
      patchActiveTab({ isSending: false });
      requestIdRef.current = null;
    }
  };

  const cancelRequest = () => {
    if (requestIdRef.current) window.wirecraft.cancelRequest(requestIdRef.current);
  };

  // ── Save request ─────────────────────────────────────────────────────────
  const handleSave = async (name: string, collectionId: string | null) => {
    setShowSaveDialog(false);
    const saved = await window.wirecraft.saveRequest({
      id: activeTab.savedRequestId,
      name,
      collectionId,
      request: activeTab.request,
    });
    patchActiveTab({ label: saved.name, savedRequestId: saved.id });
    const updated = await window.wirecraft.listSavedRequests();
    setSavedRequests(updated.map((r) => ({ ...r, request: withRequestDefaults(r.request) })));
  };

  const deleteSaved = async (id: string) => {
    await window.wirecraft.deleteSavedRequest(id);
    setSavedRequests(savedRequests.filter((r) => r.id !== id));
  };

  const duplicateSaved = async (id: string) => {
    const copy = await window.wirecraft.duplicateRequest(id);
    setSavedRequests([...savedRequests, { ...copy, request: withRequestDefaults(copy.request) }]);
  };

  const openSaved = (saved: SavedRequest) => {
    const already = tabs.find((t) => t.savedRequestId === saved.id);
    if (already) {
      setActiveTabId(already.id);
    } else {
      addTab(saved.name, withRequestDefaults({ ...saved.request }), saved.id);
    }
  };

  // ── Collections ───────────────────────────────────────────────────────────
  const handleCreateCollection = async () => {
    const name = newCollectionName.trim();
    if (!name) return;
    const col = await window.wirecraft.createCollection(name);
    setCollections([...collections, col]);
    setNewCollectionName("");
  };

  const startRename = (col: Collection) => {
    setRenamingColId(col.id);
    setRenameValue(col.name);
  };

  const commitRename = async (id: string) => {
    const name = renameValue.trim();
    if (name) {
      await window.wirecraft.renameCollection(id, name);
      setCollections(collections.map((c) => (c.id === id ? { ...c, name } : c)));
    }
    setRenamingColId(null);
  };

  const handleDeleteCollection = async (id: string) => {
    await window.wirecraft.deleteCollection(id);
    setCollections(collections.filter((c) => c.id !== id));
    setSavedRequests(savedRequests.filter((r) => r.collectionId !== id));
  };

  // ── History ───────────────────────────────────────────────────────────────
  const openHistoryEntry = (entry: HistoryEntry) => {
    addTab(
      `${entry.request.method} ${entry.request.url.slice(0, 30)}`,
      withRequestDefaults({ ...entry.request }),
    );
  };

  const handleDeleteHistoryEntry = async (id: string) => {
    await window.wirecraft.deleteHistoryEntry(id);
    setHistory(history.filter((e) => e.id !== id));
    setHistoryTotal((total) => Math.max(0, total - 1));
    setHistoryOffset((offset) => Math.max(0, offset - 1));
  };

  const handleClearHistory = async () => {
    await window.wirecraft.clearHistory();
    setHistory([]);
    setHistoryTotal(0);
    setHistoryOffset(0);
    setHistoryHasMore(false);
  };

  // ── Search ────────────────────────────────────────────────────────────────
  const runSearch = async (q: string) => {
    setSearchQuery(q);
    if (!q.trim()) { setSearchResults(null); return; }
    const results = await window.wirecraft.searchRequests(q);
    setSearchResults(results.map((r) => ({ ...r, request: withRequestDefaults(r.request) })));
  };

  // ── cURL import ───────────────────────────────────────────────────────────
  const handleCurlImport = async () => {
    if (!curlInput.trim()) return;
    const parsed = await window.wirecraft.importCurl(curlInput.trim());
    patchActiveTab({ request: withRequestDefaults({ ...activeTab.request, ...parsed }) });
    setCurlInput("");
    setShowCurlImport(false);
  };

  // ── cURL export ───────────────────────────────────────────────────────────
  const handleCurlExport = async () => {
    const curlCmd = await window.wirecraft.exportCurl(activeTab.request);
    await navigator.clipboard.writeText(curlCmd);
  };

  // ── OpenAPI import ────────────────────────────────────────────────────────
  const handleOpenApiImport = async () => {
    const result = await window.wirecraft.importOpenApi();
    if (!result) return;
    setCollections([...collections, result.collection]);
    setSavedRequests([
      ...savedRequests,
      ...result.requests.map((r) => ({ ...r, request: withRequestDefaults(r.request) })),
    ]);
  };

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <main className="shell" role="main">
      {/* ── Update banner ──────────────────────────────────────────── */}
      {updateBanner && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed", top: 0, left: 0, right: 0, zIndex: 9999,
            background: "#0ea5e9", color: "#fff", padding: "8px 16px",
            display: "flex", justifyContent: "space-between", alignItems: "center",
          }}
        >
          <span>{updateBanner}</span>
          <button
            style={{ background: "none", border: "none", color: "#fff", cursor: "pointer" }}
            onClick={() => setUpdateBanner(null)}
            aria-label="Dismiss update notification"
          >
            ✕
          </button>
        </div>
      )}

      {/* ── Sidebar ───────────────────────────────────────────────────── */}
      <aside className="sidebar" role="navigation" aria-label="Sidebar">
        <div>
          <p className="eyebrow">Workspace</p>
          <h1>WireCraft</h1>
        </div>

        {/* Search bar */}
        <div style={{ display: "flex", gap: 6 }}>
          <input
            className="inline-input"
            placeholder="Search requests…"
            value={searchQuery}
            aria-label="Search saved requests"
            onChange={(e) => void runSearch(e.target.value)}
          />
          {searchQuery && (
            <button className="icon-button" aria-label="Clear search" onClick={() => void runSearch("")}>✕</button>
          )}
        </div>

        {/* Search results pane */}
        {searchResults !== null && (
          <section className="sidebar-card" aria-label="Search results">
            <p className="eyebrow">Results ({searchResults.length})</p>
            <ul className="sidebar-list">
              {searchResults.length === 0 && (
                <li className="muted-copy" style={{ fontSize: "0.8rem" }}>No matches.</li>
              )}
              {searchResults.map((req) => (
                <li key={req.id} className="sidebar-request-row">
                  <span className={`method-badge method-badge--${req.request.method.toLowerCase()}`}>
                    {req.request.method}
                  </span>
                  <button className="sidebar-request-name" onClick={() => openSaved(req)}>
                    {req.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <nav aria-label="Sidebar sections">
          <div className="sidebar-toggle sidebar-toggle--3">
            <button
              className={`sidebar-toggle-btn${sidebarView === "collections" ? " sidebar-toggle-btn--active" : ""}`}
              onClick={() => setSidebarView("collections")}
              aria-pressed={sidebarView === "collections"}
            >
              Collections
            </button>
            <button
              className={`sidebar-toggle-btn${sidebarView === "history" ? " sidebar-toggle-btn--active" : ""}`}
              onClick={() => setSidebarView("history")}
              aria-pressed={sidebarView === "history"}
            >
              History
            </button>
            <button
              className={`sidebar-toggle-btn${sidebarView === "environments" ? " sidebar-toggle-btn--active" : ""}`}
              onClick={() => setSidebarView("environments")}
              aria-pressed={sidebarView === "environments"}
            >
              Env
            </button>
          </div>
        </nav>

        {sidebarView === "collections" && (
          <>
            {/* Import actions */}
            <div style={{ display: "flex", gap: 4 }}>
              <button
                className="ghost-button ghost-button--sm"
                style={{ flex: 1 }}
                title="Import OpenAPI spec"
                onClick={() => void handleOpenApiImport()}
              >
                Import OpenAPI
              </button>
            </div>

            <div className="sidebar-card sidebar-new-col">
              <input
                className="inline-input"
                placeholder="New collection name…"
                value={newCollectionName}
                aria-label="New collection name"
                onChange={(e) => setNewCollectionName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleCreateCollection()}
              />
              <button
                className="ghost-button"
                type="button"
                aria-label="Create collection"
                onClick={() => void handleCreateCollection()}
              >
                +
              </button>
            </div>

            {collections.length === 0 && (
              <p className="muted-copy" style={{ fontSize: "0.85rem", padding: "0 4px" }}>
                No collections yet.
              </p>
            )}

            {collections.map((col) => {
              const colRequests = savedRequests.filter((r) => r.collectionId === col.id);
              return (
                <section className="sidebar-card" key={col.id} aria-label={`Collection: ${col.name}`}>
                  <div className="sidebar-col-header">
                    {renamingColId === col.id ? (
                      <input
                        className="inline-input"
                        autoFocus
                        aria-label="Rename collection"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={() => void commitRename(col.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void commitRename(col.id);
                          if (e.key === "Escape") setRenamingColId(null);
                        }}
                      />
                    ) : (
                      <p
                        className="eyebrow"
                        style={{ flex: 1, cursor: "pointer" }}
                        onDoubleClick={() => startRename(col)}
                      >
                        {col.name}
                        {col.parentId && (
                          <span style={{ fontSize: "0.7rem", opacity: 0.6, marginLeft: 4 }}>📁</span>
                        )}
                      </p>
                    )}
                    <div className="col-actions">
                      <button
                        className="icon-button"
                        title="Rename"
                        aria-label={`Rename collection ${col.name}`}
                        onClick={() => startRename(col)}
                      >
                        ✏
                      </button>
                      <button
                        className="icon-button icon-button--danger"
                        title="Delete collection"
                        aria-label={`Delete collection ${col.name}`}
                        onClick={() => void handleDeleteCollection(col.id)}
                      >
                        🗑
                      </button>
                    </div>
                  </div>
                  <ul className="sidebar-list" role="list" aria-label={`Requests in ${col.name}`}>
                    {colRequests.map((req) => (
                      <li key={req.id} className="sidebar-request-row">
                        <span
                          className={`method-badge method-badge--${req.request.method.toLowerCase()}`}
                          aria-label={req.request.method}
                        >
                          {req.request.method}
                        </span>
                        <button className="sidebar-request-name" onClick={() => openSaved(req)}>
                          {req.name}
                        </button>
                        <button
                          className="icon-button"
                          title="Duplicate request"
                          aria-label={`Duplicate request ${req.name}`}
                          onClick={() => void duplicateSaved(req.id)}
                        >
                          ⧉
                        </button>
                        <button
                          className="icon-button icon-button--danger"
                          title="Delete request"
                          aria-label={`Delete request ${req.name}`}
                          onClick={() => void deleteSaved(req.id)}
                        >
                          ✕
                        </button>
                      </li>
                    ))}
                    {colRequests.length === 0 && (
                      <li className="muted-copy" style={{ fontSize: "0.8rem" }}>
                        Empty
                      </li>
                    )}
                  </ul>
                </section>
              );
            })}

            {savedRequests.filter((r) => !r.collectionId).length > 0 && (
              <section className="sidebar-card" aria-label="Unsorted requests">
                <p className="eyebrow">Unsorted</p>
                <ul className="sidebar-list" role="list">
                  {savedRequests
                    .filter((r) => !r.collectionId)
                    .map((req) => (
                      <li key={req.id} className="sidebar-request-row">
                        <span
                          className={`method-badge method-badge--${req.request.method.toLowerCase()}`}
                          aria-label={req.request.method}
                        >
                          {req.request.method}
                        </span>
                        <button className="sidebar-request-name" onClick={() => openSaved(req)}>
                          {req.name}
                        </button>
                        <button
                          className="icon-button"
                          title="Duplicate request"
                          aria-label={`Duplicate request ${req.name}`}
                          onClick={() => void duplicateSaved(req.id)}
                        >
                          ⧉
                        </button>
                        <button
                          className="icon-button icon-button--danger"
                          title="Delete request"
                          aria-label={`Delete request ${req.name}`}
                          onClick={() => void deleteSaved(req.id)}
                        >
                          ✕
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            )}
          </>
        )}

        {sidebarView === "history" && (
          <HistorySidebar
            history={history}
            historyTotal={historyTotal}
            historyHasMore={historyHasMore}
            isLoadingHistory={isLoadingHistory}
            onOpenHistoryEntry={openHistoryEntry}
            onDeleteHistoryEntry={(id) => void handleDeleteHistoryEntry(id)}
            onClearHistory={() => void handleClearHistory()}
            onLoadMore={() => void loadHistoryPage()}
            formatTime={formatTime}
          />
        )}

        {sidebarView === "environments" && (
          <section className="sidebar-card" aria-label="Environments">
            <p className="eyebrow">Environments</p>
            <EnvironmentManager
              environments={environments}
              activeEnvId={activeEnvId}
              onActiveChange={setActiveEnvId}
              onEnvsChange={setEnvironments}
              globalVars={globalVars}
              onGlobalVarsChange={setGlobalVars}
            />
          </section>
        )}
      </aside>

      {/* ── Workspace ─────────────────────────────────────────────────── */}
      <section className="workspace-panel" aria-label="Request editor">
        <div className="tab-bar" role="tablist" aria-label="Request tabs">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className={`tab${tab.id === activeTabId ? " tab--active" : ""}`}
              role="tab"
              aria-selected={tab.id === activeTabId}
              onClick={() => setActiveTabId(tab.id)}
            >
              <span className="tab-label">{tab.label}</span>
              <button
                className="tab-close"
                type="button"
                aria-label={`Close tab ${tab.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tab.id);
                }}
              >
                ✕
              </button>
            </div>
          ))}
          <button className="tab tab--new" type="button" aria-label="New tab" onClick={() => addTab()}>
            +
          </button>
        </div>

        <header className="workspace-header">
          <div>
            <p className="eyebrow">Request Builder</p>
            <h2>{activeTab.label}</h2>
          </div>
          <div className="header-actions">
            {/* SSL + Redirect toggles */}
            <label title="Verify SSL certificate" style={{ display: "flex", alignItems: "center", gap: 4, fontSize: "0.8rem" }}>
              <input
                type="checkbox"
                checked={activeTab.request.sslVerify !== false}
                onChange={(e) => patchRequest({ sslVerify: e.target.checked })}
                aria-label="Verify SSL"
              />
              SSL
            </label>
            <label title="Follow redirects" style={{ display: "flex", alignItems: "center", gap: 4, fontSize: "0.8rem" }}>
              <input
                type="checkbox"
                checked={activeTab.request.followRedirects !== false}
                onChange={(e) => patchRequest({ followRedirects: e.target.checked })}
                aria-label="Follow redirects"
              />
              Redirect
            </label>
            <label className="timeout-field">
              <span>Timeout</span>
              <input
                className="inline-input inline-input--compact"
                min={1000}
                step={500}
                type="number"
                aria-label="Request timeout in milliseconds"
                value={activeTab.request.timeoutMs}
                onChange={(e) =>
                  patchRequest({ timeoutMs: Number(e.target.value) || activeTab.request.timeoutMs })
                }
              />
            </label>
            <button
              className="ghost-button"
              type="button"
              title="Import from cURL"
              onClick={() => setShowCurlImport(true)}
            >
              ↓ cURL
            </button>
            <button
              className="ghost-button"
              type="button"
              title="Copy as cURL"
              onClick={() => void handleCurlExport()}
            >
              ↑ cURL
            </button>
            <button className="ghost-button" type="button" onClick={() => setShowSaveDialog(true)}>
              Save
            </button>
            {activeTab.isSending ? (
              <button className="cancel-button" type="button" onClick={cancelRequest}>
                Cancel
              </button>
            ) : (
              <button className="primary-button" type="button" onClick={() => void sendRequest()}>
                Send
              </button>
            )}
          </div>
        </header>

        <section className="editor-card editor-card--hero">
          <div className="request-line">
            <select
              className="method-select"
              aria-label="HTTP method"
              value={activeTab.request.method}
              onChange={(e) => patchRequest({ method: e.target.value as HttpMethod })}
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input
              className="url-input"
              aria-label="Request URL"
              placeholder="https://api.example.com/items  or  {{baseUrl}}/items"
              value={activeTab.request.url}
              onChange={(e) => patchRequest({ url: e.target.value })}
            />
          </div>
        </section>

        <section className="editor-card req-editor-card" aria-label="Request options">
          <div className="seg-bar" role="tablist" aria-label="Request option tabs">
            {(["params", "headers", "auth", "body", "scripts"] as RequestEditorTab[]).map((tab) => (
              <button
                key={tab}
                className={`seg-btn${requestEditorTab === tab ? " seg-btn--active" : ""}`}
                onClick={() => setRequestEditorTab(tab)}
                type="button"
                role="tab"
                aria-selected={requestEditorTab === tab}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
          <div className="req-editor-content" role="tabpanel">
            {requestEditorTab === "params" && (
              <EditableTable
                rows={activeTab.request.queryParams}
                onChange={(queryParams) => patchRequest({ queryParams })}
                keyPlaceholder="Param"
              />
            )}
            {requestEditorTab === "headers" && (
              <EditableTable
                rows={activeTab.request.headers}
                onChange={(headers) => patchRequest({ headers })}
              />
            )}
            {requestEditorTab === "auth" && (
              <AuthPanel
                auth={activeTab.request.auth}
                onChange={(auth) => patchRequest({ auth })}
              />
            )}
            {requestEditorTab === "body" && (
              <BodyPanel
                bodyType={activeTab.request.bodyType}
                body={activeTab.request.body}
                formFields={activeTab.request.formFields}
                graphqlVariables={activeTab.request.graphqlVariables}
                rawBodyMode={activeTab.request.rawBodyMode}
                onChange={(patch) => patchRequest(patch)}
              />
            )}
            {requestEditorTab === "scripts" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                <label className="auth-label">Pre-request script</label>
                <textarea
                  className="body-editor"
                  style={{ flex: 1, minHeight: 80 }}
                  aria-label="Pre-request script"
                  placeholder={"// pm.environment.set('token', '...')"}
                  spellCheck={false}
                  value={activeTab.request.preRequestScript ?? ""}
                  onChange={(e) => patchRequest({ preRequestScript: e.target.value })}
                />
                <label className="auth-label">Post-response script</label>
                <textarea
                  className="body-editor"
                  style={{ flex: 1, minHeight: 80 }}
                  aria-label="Post-response script"
                  placeholder={"// const data = pm.response.json();\n// pm.environment.set('id', data.id)"}
                  spellCheck={false}
                  value={activeTab.request.postResponseScript ?? ""}
                  onChange={(e) => patchRequest({ postResponseScript: e.target.value })}
                />
              </div>
            )}
          </div>
        </section>
      </section>

      {/* ── Response ──────────────────────────────────────────────────── */}
      <section className="response-panel" aria-label="Response viewer">
        <header className="response-header">
          <div>
            <p className="eyebrow">Response</p>
            <h2>
              {activeTab.isSending
                ? "Sending…"
                : activeTab.response
                  ? `${activeTab.response.status} ${activeTab.response.statusText}`
                  : "No response yet"}
            </h2>
          </div>
          <div className="metrics-row">
            {activeTab.response?.metrics.map((m) => (
              <div className="metric-chip" key={m.label} aria-label={`${m.label}: ${m.value}`}>
                <span>{m.label}</span>
                <strong>{m.value}</strong>
              </div>
            ))}
            {activeTab.response?.truncated && (
              <span
                title="Response body was larger than 512 KB and has been truncated"
                style={{ fontSize: "0.75rem", color: "#f59e0b", cursor: "help" }}
                aria-label="Response truncated at 512 KB"
              >
                ⚠ truncated
              </span>
            )}
            <span
              className={`status-pill ${activeTab.response?.ok ? "status-pill--ok" : "status-pill--idle"}`}
              role="status"
              aria-label={activeTab.response ? (activeTab.response.ok ? "Success" : "Error") : "Idle"}
            >
              {activeTab.response ? (activeTab.response.ok ? "Success" : "Error") : "Idle"}
            </span>
          </div>
        </header>

        <section
          className="editor-card response-card response-card--body res-tabs-card"
          aria-label="Response content"
        >
          <div className="seg-bar" role="tablist" aria-label="Response tabs">
            {(["body", "headers", "metrics"] as ResponseTab[]).map((tab) => (
              <button
                key={tab}
                className={`seg-btn${responseTab === tab ? " seg-btn--active" : ""}`}
                onClick={() => setResponseTab(tab)}
                type="button"
                role="tab"
                aria-selected={responseTab === tab}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
            {activeTab.response && (
              <button
                className="ghost-button ghost-button--sm"
                style={{ marginLeft: "auto" }}
                title="Copy response body"
                onClick={() => void navigator.clipboard.writeText(prettyBody)}
              >
                Copy body
              </button>
            )}
          </div>

          <div className="res-tab-content" role="tabpanel">
            {responseTab === "body" && (
              <SyntaxHighlight code={prettyBody} language={responseLanguage} />
            )}
            {responseTab === "headers" && (
              <pre className="response-pre response-pre--body">
                {activeTab.response
                  ? activeTab.response.headers.map(([n, v]) => `${n}: ${v}`).join("\n")
                  : "No headers available."}
              </pre>
            )}
            {responseTab === "metrics" && (
              <div className="metrics-list">
                {activeTab.response?.metrics.map((m) => (
                  <div className="metrics-list-item" key={m.label}>
                    <span>{m.label}</span>
                    <strong>{m.value}</strong>
                  </div>
                ))}
                {!activeTab.response && (
                  <p className="muted-copy">Send a request to see metrics.</p>
                )}
              </div>
            )}
          </div>
        </section>
      </section>

      {/* ── Save dialog ────────────────────────────────────────────────── */}
      {showSaveDialog && (
        <SaveDialog
          initialName={activeTab.label === "New Request" ? "" : activeTab.label}
          collections={collections}
          initialCollectionId={
            activeTab.savedRequestId
              ? (savedRequests.find((r) => r.id === activeTab.savedRequestId)?.collectionId ?? null)
              : null
          }
          onSave={(name, colId) => void handleSave(name, colId)}
          onClose={() => setShowSaveDialog(false)}
        />
      )}

      {/* ── cURL import dialog ─────────────────────────────────────────── */}
      {showCurlImport && (
        <div
          className="dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Import from cURL"
          onClick={() => setShowCurlImport(false)}
        >
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Import from cURL</h3>
            <textarea
              className="body-editor"
              style={{ minHeight: 120, width: "100%" }}
              placeholder={"curl 'https://api.example.com/data' \\\n  -H 'Authorization: Bearer …' \\\n  -d '{}'"}
              value={curlInput}
              spellCheck={false}
              autoFocus
              aria-label="Paste cURL command here"
              onChange={(e) => setCurlInput(e.target.value)}
            />
            <div className="dialog-actions">
              <button className="ghost-button" type="button" onClick={() => setShowCurlImport(false)}>
                Cancel
              </button>
              <button
                className="primary-button"
                type="button"
                disabled={!curlInput.trim()}
                onClick={() => void handleCurlImport()}
              >
                Import
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
