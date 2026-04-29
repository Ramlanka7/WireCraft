# WireCraft

WireCraft is an Electron-first, local-first API client focused on fast request building, secure execution, and a desktop workflow that can grow into collections, environments, scripting, and collection runs.

## Current implementation

This repository now contains the first implementation slice:

- Electron main process with secure `preload` bridge
- React + TypeScript renderer
- Typed IPC contract for request execution
- Minimal request builder UI
- Main-process HTTP execution with timeout support and response metrics

## Planned architecture

- Renderer: React UI, request editing, response rendering, tab and layout state
- Preload: minimal typed bridge, no direct Node.js access in the renderer
- Main process: HTTP execution, persistence, secrets, scripting, collection running
- Persistence target: SQLite for structured local data and future sync metadata

## Tech stack

- Electron
- React
- TypeScript
- Vite
- Native Node.js `fetch` in the main process for initial HTTP execution

## Scripts

- `npm run dev`: start Vite and Electron together
- `npm run build`: build renderer and Electron entrypoints
- `npm run typecheck`: run TypeScript checks across renderer and Electron code

## Next implementation steps

1. Persist requests, collections, and environments in SQLite
2. Add variable resolution and scoped environments
3. Add authentication editors and secure secret storage
4. Add saved requests, tabs, and collection tree interactions
5. Add pre-request scripts and collection runs