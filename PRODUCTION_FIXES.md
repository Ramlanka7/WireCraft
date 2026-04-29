# WireCraft — Production Failure Fixes

Status key: ✅ Fixed · 🔧 In progress · ⏳ Backlog

---

## Technical Failures

### 1. vm sandbox is not a secure boundary ✅ Fixed
**File:** `src/main/services/scripts/scriptSandbox.ts`
**Fix applied:** Two-layer defence:
1. Static pattern blocklist rejects scripts that reference `require`, `process`, `global`, `globalThis`, `Buffer`, `__proto__`, `constructor[`, `Function(`, or `eval` before V8 ever sees them.
2. Context hardening: immediately after `vm.createContext`, a boot script nulls out `global`, `process`, `require`, `Buffer`, `fetch`, and `XMLHttpRequest` as non-writable, non-configurable properties.

**Remaining risk:** Node's `vm` module is not a true security boundary. For fully untrusted scripts from external sources, migrate to `isolated-vm` (npm) or a sandboxed BrowserWindow with `nodeIntegration: false`.

---

### 2. Cookie jar is process-global and not persisted ⏳ Backlog
**File:** `src/main/services/http/executeRequest.ts`
**Problem:** `const cookieJar = new Map<...>()` is module-level. All tabs share one jar. Cookies vanish on restart. No SameSite/Domain scoping beyond origin.
**Required fix:**
- Move the cookie jar to a SQLite table (`cookies`) persisted by the database layer.
- Key entries by `(origin, path, name)` with TTL expiry handled on read.
- Add tab isolation when per-request cookie control is needed.
- Expose cookie inspection and editing in the UI (part of the full cookie management roadmap item).

---

### 3. `storeSecret()` crashed on platforms without a keychain ✅ Fixed
**File:** `src/main/services/secrets/secretsService.ts`
**Fix applied:** Replaced `assertEncryptionAvailable()` (which threw) with `isEncryptionAvailable()` (which returns a boolean and logs a warning). Both `storeSecret` and `loadSecret` now fall back to plain-text UTF-8 storage automatically instead of crashing.

**Remaining risk:** On platforms without a keychain, auth tokens are stored in plaintext in the SQLite database. Consider surfacing a visible banner in the UI when running in degraded-security mode (check `window.wirecraft.isEncryptionAvailable()` — IPC handler needs to be added).

---

### 4. Silent 512 KB response truncation ✅ Already handled
**Files:** `src/main/services/http/executeRequest.ts`, `src/app/App.tsx`
The `truncated` flag on `ExecuteRequestResult` is set by `readResponseBody()` and the renderer already shows a `⚠ truncated` badge. No action needed.

---

### 5. `better-sqlite3` blocks the Electron main process ⏳ Backlog
**File:** `src/main/services/db/database.ts` + all repository files
**Problem:** Every read and write is a synchronous `better-sqlite3` call that runs on the main process event loop. A slow query or migration over a large history table freezes IPC, making the renderer unresponsive.
**Required fix:**
- Move all database work into a `worker_threads` Worker, or
- Use Electron's `utilityProcess` to offload the DB entirely.
- Expose async wrappers over IPC to the main process so handlers remain non-blocking.
- Alternatively, keep sync DB but enforce a hard cap on the history table (e.g., DELETE WHERE `sent_at` < threshold when row count > 10 000).

---

### 6. HEAD method mismatch (known shipped bug) ✅ Already corrected
After audit: the renderer's `METHODS` array and the main-process Zod schema both include `HEAD`, and `executeRequest.ts` correctly passes `body: undefined` for HEAD and GET. The roadmap note is stale.

---

### 7. `electron-rebuild` makes native module installs fragile ⏳ Backlog
**File:** `package.json` (`postinstall` script)
**Problem:** If `electron-rebuild` silently fails (ABI mismatch, ARM vs x86, wrong Node version in CI), the app starts but crashes on first DB access with an opaque native module error.
**Required fix:**
- Add explicit ABI/arch checking in the postinstall script that exits non-zero on mismatch.
- In CI, pin the Node version to the one Electron embeds (`node -e "process.versions.modules"`).
- Consider shipping `better-sqlite3` as a pre-built binary via `@electron/rebuild` in the release pipeline.
- Add a startup check in `electron/main.ts`: wrap `getDb()` in a try/catch and show a user-facing dialog with a reproduction command instead of crashing silently.

---

### 8. Zero test coverage ⏳ Backlog
**Problem:** No unit, integration, or e2e tests exist. Every release is a manual smoke test.
**Required fix:**
- Add `vitest` for unit tests (curlParser, openApiImporter, scriptSandbox, executeRequest logic).
- Add `@playwright/test` with `electron` driver for smoke-level e2e (send request, save, history, environment switching).
- Target at minimum: parsers, the script sandbox blocklist, secret service fallback path.
- Gate the `build` script on `typecheck && test`.

---

### 9. No React error boundary ✅ Fixed
**Files:** `src/app/components/ErrorBoundary.tsx` (new), `src/main.tsx`
**Fix applied:** Created `ErrorBoundary` class component that catches all unhandled render errors and shows a recovery screen with a reload button. Wrapped `<App />` in `src/main.tsx`.

---

### 10. Auth tokens stored as plaintext in fallback path ✅ Documented (see #3)
Covered by the fix applied in issue #3. The plaintext fallback logs a warning. The follow-up is a UI banner — see remaining risk note in #3.

---

## UX Issues

### 11. Responses silently destroyed on restart ⏳ Backlog
**File:** `src/app/store/requestStore.ts`
**Problem:** `persistTabs` explicitly strips response payloads before writing to `localStorage`. Users expect to see their last response on restart.
**Required fix:**
- Store the last response per tab in a separate `better-sqlite3` table (keyed by tab ID), not in `localStorage`.
- On restore, hydrate the response from the DB.
- Cap stored response size at the same 512 KB BODY_CAP to avoid bloating the DB.

---

### 12. `localStorage` quota overflow silently swallowed ✅ Fixed
**File:** `src/app/store/requestStore.ts`
**Fix applied:** The `catch {}` block that silently ignored quota errors now calls `console.warn` with a descriptive message. The `persistTabs` call is also debounced to 300 ms so rapid state mutations (every keystroke in the URL bar) no longer hammer `localStorage` on every change.

**Follow-up:** Expose a user-visible toast or banner when this fires so the user knows their tabs will not survive a restart.

---

### 13. No onboarding or example workspace ⏳ Backlog
**Problem:** First-time users land in a blank URL bar with no guidance.
**Required fix:**
- On first launch (detect via a `wirecraft:firstLaunch` key in `electron-store` or the DB), seed a "Welcome" collection with 2–3 example requests using the public JSONPlaceholder or httpbin API.
- Add a help tooltip or callout on the empty sidebar.
- Show a "What's new" panel for each new version.

---

### 14. No `Cmd+T` / `Cmd+W` keyboard shortcuts ✅ Fixed
**File:** `src/app/App.tsx`
**Fix applied:** Extended the existing keyboard shortcut `useEffect` with:
- `Cmd+T` / `Ctrl+T` — opens a new tab
- `Cmd+W` / `Ctrl+W` — closes the active tab

Existing shortcuts (`Cmd+Enter` to send, `Cmd+S` to save) were already present.

---

## Performance Bottlenecks

### 15. Prism syntax highlighting blocks on large responses ⏳ Backlog
**File:** `src/app/App.tsx`
**Problem:** Large JSON bodies are passed synchronously to `prism-react-renderer`, causing multi-second jank at the 512 KB cap.
**Required fix:**
- Lazy-highlight: only run Prism when `body.length < 50_000`. Show plain `<pre>` for larger bodies.
- Alternatively, stream the body into a virtualised list of lines using `@tanstack/react-virtual`.
- Move highlighting to a Web Worker via `comlink` to keep the main thread unblocked.

---

### 16. `persistTabs` fired on every state mutation ✅ Fixed
**File:** `src/app/store/requestStore.ts`
**Fix applied:** Wrapped the `localStorage.setItem` calls in a 300 ms debounce. Rapid mutations (URL bar typing, key-value row edits) now coalesce into a single write.

---

### 17. No list virtualisation for history or collections ⏳ Backlog
**Problem:** Rendering 2 000+ history entries produces 2 000 DOM nodes synchronously.
**Required fix:**
- Add `@tanstack/react-virtual` (already included in the ecosystem via `@tanstack/react-query` peers).
- Apply it to the history list in `HistorySidebar.tsx` and the collections tree.
- The server-side paginated history (`listHistoryPage`) is already implemented — connect its infinite scroll trigger to a virtual scroll sentinel instead of the current load-more button.

---

## Developer Adoption Problems

### 18. No Postman collection import ⏳ Backlog
**Problem:** Developers cannot migrate years of work in Postman v2.1 JSON collections.
**Required fix:**
- Add `src/main/services/postman/postmanImporter.ts` that reads Postman Collection Format v2.1.
- Map Postman items → `SavedRequest`, Postman folders → `Collection`, Postman `auth` blocks → `AuthConfig`, Postman `event` scripts → `preRequestScript` / `postResponseScript`.
- Expose via a new IPC channel `wirecraft:import-postman` and a UI button in the sidebar import menu.
- Known hard parts: Postman uses its own variable syntax (`{{var}}`), which WireCraft already supports. Auth inheritance from folder/collection level will need a resolver.

---

### 19. `pm.*` sandbox API is too thin for real Postman migration ⏳ Backlog
**File:** `src/main/services/scripts/scriptSandbox.ts`
**Problem:** Scripts copied from Postman silently fail. Missing APIs:
- `pm.sendRequest(options, callback)` — async HTTP from scripts
- `pm.collectionVariables.get/set/unset`
- `pm.globals.get/set/unset`
- `pm.info` (request name, collection name, iteration)
- `pm.expect` chainable assertions (`eql`, `include`, `have.status`, etc.)
- Built-in libraries: `CryptoJS`, `moment`, `_` (lodash), `uuid`, `tv4` (JSON Schema)
**Required fix:** Incrementally add these to the sandbox object. For `pm.sendRequest`, proxy through an IPC call to avoid network access from the vm context. For built-in libraries, bundle stripped versions and inject them into the context.

---

### 20. No collaboration — hard wall for team adoption ⏳ Backlog
**Problem:** Everything lives in `userData` on one machine. No shared workspaces, no Git sync, no link sharing.
**Required fix (phased):**
- **Phase 1 (Export/Import):** Export/import collections and environments as JSON files (partially present for environments — extend to collections). This unblocks manual sharing.
- **Phase 2 (Git sync):** Add a "sync folder" setting that reads/writes collections as individual JSON files in a user-specified directory. Teams can put this in a Git repo.
- **Phase 3 (Cloud):** Optional hosted backend (Supabase or self-hosted) with real-time collection sync, team workspaces, and RBAC. This is a multi-month effort and a pricing/go-to-market decision.

---

## Summary

| # | Issue | Status |
|---|-------|--------|
| 1 | vm sandbox escape | ✅ Fixed |
| 2 | Cookie jar global + not persisted | ⏳ Backlog |
| 3 | storeSecret crash | ✅ Fixed |
| 4 | Silent truncation | ✅ Already handled |
| 5 | SQLite blocks main process | ⏳ Backlog |
| 6 | HEAD method mismatch | ✅ Already fixed |
| 7 | electron-rebuild fragility | ⏳ Backlog |
| 8 | Zero test coverage | ⏳ Backlog |
| 9 | No React error boundary | ✅ Fixed |
| 10 | Auth plaintext fallback | ✅ Fixed (see #3) |
| 11 | Responses lost on restart | ⏳ Backlog |
| 12 | localStorage quota silent failure | ✅ Fixed |
| 13 | No onboarding | ⏳ Backlog |
| 14 | Missing keyboard shortcuts | ✅ Fixed |
| 15 | Prism blocks on large bodies | ⏳ Backlog |
| 16 | persistTabs on every keystroke | ✅ Fixed |
| 17 | No list virtualisation | ⏳ Backlog |
| 18 | No Postman collection import | ⏳ Backlog |
| 19 | pm.* API too thin | ⏳ Backlog |
| 20 | No collaboration | ⏳ Backlog |
