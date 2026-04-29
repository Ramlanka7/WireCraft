# WireCraft Postman Parity Roadmap

This document lists the implementation work needed to move WireCraft closer to Postman.

It is based on the currently implemented product surface in this repository, not on planned capabilities. Items are grouped by parity level:

- Core features: expected from a serious day-to-day API client
- Advanced features: deeper testing, automation, and API lifecycle tooling
- Enterprise features: team, admin, governance, and compliance capabilities

Status labels:

- Present: implemented and exposed well enough to count
- Partial: some plumbing exists, but the user-facing feature is incomplete
- Missing: not implemented in a meaningful way

## Current baseline

WireCraft already has a useful local desktop foundation:

- HTTP request builder
- Params and headers editing
- Basic auth, bearer auth, and API key auth
- JSON, form, multipart, raw, and GraphQL request bodies
- Saved requests and collections
- Local history
- Environments with simple variable interpolation
- cURL import/export
- OpenAPI import
- Request scripts
- Secure local auth-secret persistence

WireCraft is still far from Postman in breadth, edge-case handling, collaboration, automation, and enterprise controls.

## Core Features

### Request building and transport

- [ ] Support full HTTP method parity.
  Current state: Partial.
  Needed:
  - OPTIONS, TRACE, CONNECT, and custom methods
  - Fix the current HEAD mismatch between renderer options and main-process validation
  - Ensure imported methods from OpenAPI and cURL survive validation

- [ ] Add full cookie management.
  Current state: Missing.
  Needed:
  - Cookie jar with domain/path scoping
  - Per-request cookie inspection and editing
  - Session and persistent cookies
  - Clear-cookie controls
  - Correct handling of duplicate cookie names by path/domain

- [ ] Add proxy and transport configuration.
  Current state: Missing except SSL verify and redirect toggle.
  Needed:
  - HTTP and HTTPS proxy support
  - Proxy auth
  - Bypass lists / no-proxy rules
  - SOCKS proxy support if desired for parity
  - Per-request and global network configuration

- [ ] Add TLS and certificate controls.
  Current state: Partial.
  Needed:
  - Client certificate selection
  - CA certificate configuration
  - Hostname-specific certificate mapping
  - Better UX around SSL verification failures
  - Clear display of certificate errors and trust state

- [ ] Add richer timeout and redirect controls.
  Current state: Partial.
  Needed:
  - Separate connect/read/request timeout semantics if possible
  - Redirect chain capture and display
  - Max redirect count
  - Control over preserving auth/headers across redirects
  - Correct handling for 301/302/303 vs 307/308 body replay behavior

- [ ] Add binary-safe request and response handling.
  Current state: Missing.
  Needed:
  - Binary request body mode
  - Binary response download
  - Response save-to-file
  - Non-text rendering strategy for images, PDFs, archives, and arbitrary blobs
  - Avoid lossy text decoding for unknown content-types

### Auth

- [ ] Add auth methods beyond basic, bearer, and API key.
  Current state: Missing.
  Needed:
  - OAuth 2.0 flows
  - OAuth 1.0
  - Digest auth
  - NTLM
  - Hawk
  - AWS Signature Version 4
  - JWT helper flows if desired

- [ ] Add auth inheritance and scoped auth configuration.
  Current state: Missing.
  Needed:
  - Collection-level auth
  - Folder-level auth
  - Request-level override behavior
  - Clear precedence rules

- [ ] Expand secret handling beyond saved auth values.
  Current state: Partial.
  Needed:
  - Secret values for environment variables
  - Masked display in UI
  - Secret rotation UX
  - Explicit separation between synced and local-only secrets if sync is added later

### Body editors and content-type workflows

- [ ] Improve raw body editing.
  Current state: Partial.
  Needed:
  - Explicit raw modes for JSON, XML, HTML, JavaScript, and plain text
  - Content-type presets
  - Better formatting and validation helpers
  - Syntax-aware error hints where feasible

- [ ] Add true multipart file uploads.
  Current state: Partial.
  Needed:
  - File picker support
  - File and text fields together
  - Multiple files per key
  - Filename and content-type overrides
  - Large-file handling without loading entire payloads into memory

- [ ] Improve GraphQL support.
  Current state: Partial.
  Needed:
  - Schema introspection
  - Documentation explorer
  - Operation browser
  - Saved GraphQL operations / tabs
  - Error-aware variable validation
  - Better handling for GraphQL over non-default endpoints and headers

### Variables and environments

- [ ] Expand variable scope model.
  Current state: Partial.
  Needed:
  - Local variables
  - Collection variables
  - Global variables
  - Runner/data variables
  - Secret variable types
  - Deterministic resolution order

- [ ] Improve variable interpolation.
  Current state: Partial.
  Needed:
  - Support keys beyond simple `\w+`
  - Dotted and dashed variable names
  - Better escaping behavior
  - Detection of unresolved variables
  - Preview of resolved request before send
  - Dynamic variables if parity is a goal

- [ ] Add environment import/export and duplication.
  Current state: Missing.
  Needed:
  - Export environments to file
  - Import environments from file
  - Duplicate / clone environments
  - Conflict handling for duplicate names and keys

### Collections, tabs, and workspace organization

- [ ] Add real folders and nested organization.
  Current state: Partial.
  Needed:
  - Folder tree UI
  - Nested folder operations
  - Move requests between folders
  - Drag and drop reordering
  - Folder-level metadata and auth inheritance

- [ ] Improve tab and workspace persistence.
  Current state: Missing.
  Needed:
  - Restore open tabs on relaunch
  - Unsaved tab persistence
  - Dirty state indicators
  - Duplicate tab
  - Close-all / close-others actions

- [ ] Add request duplication and templating flows.
  Current state: Missing.
  Needed:
  - Duplicate request
  - Duplicate collection
  - Save as new
  - Request templates / starter requests

### Response viewer and history

- [ ] Expand response viewing modes.
  Current state: Partial.
  Needed:
  - Pretty, raw, and preview modes
  - HTML preview
  - Image preview
  - JSON tree view
  - XML formatting
  - Response search

- [ ] Improve response metadata and metrics.
  Current state: Partial.
  Needed:
  - Detailed timing breakdown
  - Response size split by headers/body if possible
  - Redirect timeline
  - TLS and connection metadata where available
  - Clear handling of compressed responses

- [ ] Improve large-response handling.
  Current state: Partial.
  Needed:
  - Streamed display or partial loading strategy
  - Safer truncation UX
  - Download original body even if UI truncates
  - Avoid history bloat from very large payloads

- [ ] Upgrade history.
  Current state: Partial.
  Needed:
  - Paging in UI, not just backend
  - Search and filter history
  - Re-run history entries
  - Pin / favorite history entries
  - History retention policy
  - Correct handling for duplicated requests and cancelled requests

### Import/export and onboarding

- [ ] Expand cURL import/export coverage.
  Current state: Partial.
  Needed:
  - More flags and quoting edge cases
  - File upload flags
  - Cookie flags
  - Proxy flags
  - TLS/cert flags
  - Compressed request flags
  - Robust shell parsing across zsh/bash variants
  - Better handling of repeated headers and query params

- [ ] Expand OpenAPI import substantially.
  Current state: Partial.
  Needed:
  - Full method coverage
  - Better server selection
  - Tags to folders/collections
  - Auth scheme import
  - Parameter inheritance
  - Request examples
  - Multiple content-types
  - Better schema-derived body generation
  - Cookie parameter import
  - Better naming and duplicate handling

- [ ] Add more import/export formats.
  Current state: Missing.
  Needed:
  - Postman collection import
  - Postman environment import
  - Swagger 2 support if desired
  - HAR import
  - Export of collections/environments from WireCraft

- [ ] Add code generation.
  Current state: Missing.
  Needed:
  - cURL is already present
  - Add JavaScript fetch
  - Node.js axios
  - Python requests
  - Go, Java, C#, and other popular targets if parity is desired

### UX and day-to-day usability

- [ ] Add request validation and error guidance.
  Current state: Partial.
  Needed:
  - Method/body consistency hints
  - Invalid URL guidance
  - Invalid JSON warnings before send
  - Invalid GraphQL variables warning
  - Missing auth field prompts

- [ ] Add keyboard shortcuts and productivity actions.
  Current state: Missing.
  Needed:
  - Send request shortcut
  - Save shortcut
  - Tab navigation
  - Search shortcut
  - Duplicate/close tab shortcuts

- [ ] Add better clipboard and export actions.
  Current state: Partial.
  Needed:
  - Copy response body
  - Copy headers
  - Copy URL with resolved params
  - Copy full request
  - Copy response as JSON/text

## Advanced Features

### Testing and scripting

- [ ] Build a real testing model instead of raw script execution.
  Current state: Partial.
  Needed:
  - Structured pass/fail test results
  - Named assertions in UI
  - Failure messages surfaced to users
  - Persisted test results for runs
  - Clear distinction between script logs, runtime errors, and failed assertions

- [ ] Expand the sandbox API.
  Current state: Partial.
  Needed:
  - More of the Postman `pm` surface
  - Collection variables
  - Globals
  - Iteration data
  - Better request and response helpers
  - More complete assertion utilities
  - Deterministic async behavior and execution constraints

- [ ] Add script authoring UX.
  Current state: Missing.
  Needed:
  - Syntax highlighting
  - Snippets / autocomplete
  - Test result panel
  - Log viewer
  - Runtime variable inspector

### Collection runner and automation

- [ ] Build a collection runner UI.
  Current state: Partial backend-only plumbing.
  Needed:
  - Run collection action in renderer
  - Progress UI
  - Per-request result list
  - Summary of passes/failures
  - Stop / cancel runs
  - Retry behavior

- [ ] Make collection running feature-complete.
  Current state: Partial.
  Needed:
  - Honor selected environment
  - Folder-level runs
  - Run subset of requests
  - Iteration counts
  - Delay between requests
  - Continue-on-failure settings
  - Preserve and inspect run logs

- [ ] Add data-driven runs.
  Current state: Missing.
  Needed:
  - CSV input
  - JSON input
  - Mapping data rows into variables
  - Per-iteration reports
  - Failure isolation by iteration

- [ ] Add scheduled runs and monitoring.
  Current state: Missing.
  Needed:
  - Scheduled collection execution
  - Notifications or reporting
  - Historical monitor results
  - Alert thresholds

### API lifecycle features

- [ ] Add API entity model and schema management.
  Current state: Missing.
  Needed:
  - APIs separate from collections
  - Schema version management
  - Link requests/tests/docs/mocks to APIs
  - Multiple environments per API

- [ ] Add contract validation.
  Current state: Missing.
  Needed:
  - Validate requests against schema
  - Validate responses against schema
  - Surface mismatches clearly
  - Support per-operation validation rules

- [ ] Add documentation generation.
  Current state: Missing.
  Needed:
  - Publishable API docs
  - Request/response examples
  - Environment-aware examples
  - Schema-linked docs pages

- [ ] Add mock server capabilities.
  Current state: Missing.
  Needed:
  - Mock responses from examples
  - Per-endpoint mock configuration
  - Dynamic response selection rules
  - Sharing or local exposure model

- [ ] Add visual workflow tooling.
  Current state: Missing.
  Needed:
  - Request chaining UI
  - Variable mapping between steps
  - Conditional branching if parity is a goal

### Broader protocol support

- [ ] Add WebSocket support.
  Current state: Missing.

- [ ] Add gRPC support.
  Current state: Missing.

- [ ] Consider SSE, GraphQL subscriptions, and other protocol workflows.
  Current state: Missing.

### Collaboration and sync

- [ ] Add account-backed sync if parity is a goal.
  Current state: Missing.
  Needed:
  - Sync collections
  - Sync environments
  - Sync tabs/history preferences as appropriate
  - Conflict resolution
  - Offline-first merge strategy

- [ ] Add sharing and collaboration.
  Current state: Missing.
  Needed:
  - Shared workspaces
  - Comments
  - Fork/merge flows
  - Change history
  - Review workflows

- [ ] Add versioning and change tracking.
  Current state: Missing.
  Needed:
  - Collection revisions
  - Diff viewer
  - Restore previous versions
  - Merge conflict handling

## Enterprise Features

### Identity and access

- [ ] Add organizations, teams, and shared workspaces.
  Current state: Missing.

- [ ] Add role-based access control.
  Current state: Missing.

- [ ] Add SSO.
  Current state: Missing.

- [ ] Add user provisioning and deprovisioning.
  Current state: Missing.

### Governance and compliance

- [ ] Add audit logging.
  Current state: Missing.

- [ ] Add admin controls and org-wide policy management.
  Current state: Missing.

- [ ] Add API governance rules.
  Current state: Missing.
  Needed:
  - Schema linting
  - Naming rules
  - Security rule enforcement
  - Review gates

- [ ] Add enterprise secret governance.
  Current state: Missing.

- [ ] Add retention, backup, and compliance controls.
  Current state: Missing.

### Enterprise platform features

- [ ] Add centralized analytics and usage reporting.
  Current state: Missing.

- [ ] Add internal API catalog / discovery workflows.
  Current state: Missing.

- [ ] Add controlled publishing and sharing boundaries.
  Current state: Missing.

## Edge Cases That Should Not Be Skipped

These are easy to miss and matter if the goal is to be credibly close to Postman.

- [ ] HEAD requests must work end-to-end, including validation and response handling with no body assumptions.
- [ ] Duplicate headers with the same name must behave predictably.
- [ ] Duplicate query parameters and ordered query params should be preserved where relevant.
- [ ] Cookie collisions by domain/path must be handled correctly.
- [ ] Multipart requests must support files, empty file fields, repeated field names, and large payloads.
- [ ] Response handling must not corrupt binary payloads by forcing text decoding.
- [ ] OpenAPI import should respect parameter inheritance from path-level definitions.
- [ ] OpenAPI import should not silently drop unsupported operations without telling the user.
- [ ] cURL parsing must handle quoted strings, escaped quotes, line continuations, and repeated flags robustly.
- [ ] OAuth token refresh and token storage must be designed safely.
- [ ] Redirects that change method semantics must be transparent to the user.
- [ ] Cancelled requests, timed-out requests, and TLS failures should appear distinctly in history and run results.
- [ ] Large request and response bodies should not degrade the app or bloat SQLite history uncontrollably.
- [ ] Secret values should never leak into logs, exports, screenshots, or plain-text sync payloads.
- [ ] Variable resolution must be deterministic and inspectable when multiple scopes exist.
- [ ] Collection runs must isolate per-iteration state correctly when data-driven execution is added.
- [ ] History pagination and search should remain fast on large local datasets.
- [ ] Importing malformed or partial specs should fail with actionable errors, not silent partial results.

## Suggested Implementation Order

If the goal is to get materially closer to Postman without overbuilding too early, the most rational order is:

### Phase 1: Complete the core API client

- [ ] Fix HTTP method parity, starting with HEAD support
- [ ] Add cookie jar support
- [ ] Add file uploads and binary request/response handling
- [ ] Improve raw body editing and response viewers
- [ ] Expand variable scopes and interpolation
- [ ] Build real folder organization and workspace persistence
- [ ] Upgrade OpenAPI and cURL handling

### Phase 2: Make automation credible

- [ ] Build structured test results
- [ ] Expand sandbox APIs
- [ ] Ship collection runner UI
- [ ] Add data-driven runs
- [ ] Add better run reporting and cancellation

### Phase 3: Add API platform features

- [ ] Documentation generation
- [ ] Mock servers
- [ ] Contract validation
- [ ] API entity model and schema versioning
- [ ] Code generation
- [ ] Broader protocol support

### Phase 4: Add cloud and team capabilities

- [ ] Sync
- [ ] Shared workspaces
- [ ] Collaboration and versioning
- [ ] Access control and identity

### Phase 5: Add enterprise controls

- [ ] Audit logs
- [ ] Governance rules
- [ ] Admin controls
- [ ] Analytics and compliance features

## Practical Note

Being close to Postman does not require implementing enterprise features first.

The fastest way to become competitive is:

1. Make the standalone desktop API client excellent.
2. Make testing and collection runs reliable.
3. Only then decide whether collaboration, cloud sync, and enterprise governance fit the product strategy.