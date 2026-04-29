import { getDb } from './database.js';
import {
  encryptAuthSecrets,
  decryptAuthSecrets,
  deleteRequestSecrets,
} from '../secrets/secretsService.js';
import type {
  Collection,
  Environment,
  ExecuteRequestInput,
  ExecuteRequestResult,
  HistoryEntry,
  HistoryPage,
  KeyValueRow,
  SavedRequest,
} from '../../../shared/contracts/ipc.js';
import { withHistoryRecovery } from '../health/runtimeHealth.js';

// ─── Collections ─────────────────────────────────────────────────────────────

export const listCollections = (): Collection[] => {
  const rows = getDb()
    .prepare('SELECT id, name, parent_id, vars_json, created_at FROM collections ORDER BY created_at ASC')
    .all() as { id: string; name: string; parent_id: string | null; vars_json: string; created_at: number }[];

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    parentId: r.parent_id,
    variables: JSON.parse(r.vars_json ?? '[]') as KeyValueRow[],
    createdAt: r.created_at,
  }));
};

export const createCollection = (name: string, parentId?: string | null): Collection => {
  const collection: Collection = {
    id: crypto.randomUUID(),
    name,
    parentId: parentId ?? null,
    variables: [],
    createdAt: Date.now(),
  };

  getDb()
    .prepare('INSERT INTO collections (id, name, parent_id, vars_json, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(collection.id, collection.name, collection.parentId, '[]', collection.createdAt);

  return collection;
};

export const updateCollectionVariables = (collectionId: string, variables: KeyValueRow[]): void => {
  getDb()
    .prepare('UPDATE collections SET vars_json = ? WHERE id = ?')
    .run(JSON.stringify(variables), collectionId);
};

export const renameCollection = (id: string, name: string): void => {
  getDb().prepare('UPDATE collections SET name = ? WHERE id = ?').run(name, id);
};

export const deleteCollection = (id: string): void => {
  getDb().prepare('DELETE FROM collections WHERE id = ?').run(id);
};

// ─── Saved Requests ───────────────────────────────────────────────────────────

type SaveInput = Omit<SavedRequest, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

export const saveRequest = (input: SaveInput): SavedRequest => {
  const now = Date.now();
  const db = getDb();

  const existing = input.id
    ? (db.prepare('SELECT created_at FROM saved_requests WHERE id = ?').get(input.id) as
        | { created_at: number }
        | undefined)
    : undefined;

  const id = input.id ?? crypto.randomUUID();

  // Encrypt auth secrets and store as refs
  const encryptedRequest = {
    ...input.request,
    auth: encryptAuthSecrets(id, input.request.auth),
  };

  const saved: SavedRequest = {
    id,
    name: input.name,
    collectionId: input.collectionId,
    request: input.request, // return plaintext to caller
    createdAt: existing?.created_at ?? now,
    updatedAt: now,
  };

  db.prepare(`
    INSERT INTO saved_requests (id, name, collection_id, request_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name          = excluded.name,
      collection_id = excluded.collection_id,
      request_json  = excluded.request_json,
      updated_at    = excluded.updated_at
  `).run(
    saved.id,
    saved.name,
    saved.collectionId ?? null,
    JSON.stringify(encryptedRequest),
    saved.createdAt,
    saved.updatedAt,
  );

  return saved;
};

const rowToSavedRequest = (r: {
  id: string;
  name: string;
  collection_id: string | null;
  request_json: string;
  created_at: number;
  updated_at: number;
}): SavedRequest => {
  const raw = JSON.parse(r.request_json) as Omit<ExecuteRequestInput, 'requestId'>;
  return {
    id: r.id,
    name: r.name,
    collectionId: r.collection_id,
    request: { ...raw, auth: decryptAuthSecrets(raw.auth) },
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
};

export const listSavedRequests = (): SavedRequest[] => {
  const rows = getDb()
    .prepare(
      'SELECT id, name, collection_id, request_json, created_at, updated_at FROM saved_requests ORDER BY updated_at DESC',
    )
    .all() as Parameters<typeof rowToSavedRequest>[0][];
  return rows.map(rowToSavedRequest);
};

export const deleteSavedRequest = (id: string): void => {
  getDb().prepare('DELETE FROM saved_requests WHERE id = ?').run(id);
  deleteRequestSecrets(id);
};

export const duplicateSavedRequest = (id: string): SavedRequest => {
  const original = getDb()
    .prepare('SELECT id, name, collection_id, request_json, created_at, updated_at FROM saved_requests WHERE id = ?')
    .get(id) as Parameters<typeof rowToSavedRequest>[0] | undefined;
  if (!original) throw new Error(`Request ${id} not found`);

  const src = rowToSavedRequest(original);
  const now = Date.now();
  const newId = crypto.randomUUID();
  const newName = `${src.name} (copy)`;
  const duplicatedRequest = {
    ...src.request,
    auth: encryptAuthSecrets(newId, src.request.auth),
  };

  getDb()
    .prepare(`INSERT INTO saved_requests (id, name, collection_id, request_json, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(newId, newName, src.collectionId ?? null, JSON.stringify(duplicatedRequest), now, now);

  return { ...src, id: newId, name: newName, createdAt: now, updatedAt: now };
};

export const moveSavedRequest = (id: string, collectionId: string | null): void => {
  getDb()
    .prepare('UPDATE saved_requests SET collection_id = ?, updated_at = ? WHERE id = ?')
    .run(collectionId ?? null, Date.now(), id);
};

export const searchRequests = (query: string): SavedRequest[] => {
  if (!query.trim()) return listSavedRequests();
  const pattern = `%${query.replace(/[%_]/g, '\\$&')}%`;
  const rows = getDb()
    .prepare(
      `SELECT id, name, collection_id, request_json, created_at, updated_at
       FROM saved_requests
       WHERE name LIKE ? ESCAPE '\\' OR request_json LIKE ? ESCAPE '\\'
       ORDER BY updated_at DESC
       LIMIT 100`,
    )
    .all(pattern, pattern) as Parameters<typeof rowToSavedRequest>[0][];
  return rows.map(rowToSavedRequest);
};

// ─── Environments ─────────────────────────────────────────────────────────────

export const listEnvironments = (): Environment[] => {
  const rows = getDb()
    .prepare('SELECT id, name, vars_json FROM environments ORDER BY created_at ASC')
    .all() as { id: string; name: string; vars_json: string }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    variables: JSON.parse(r.vars_json) as KeyValueRow[],
  }));
};

export const getEnvironment = (id: string): Environment | null => {
  const row = getDb()
    .prepare('SELECT id, name, vars_json FROM environments WHERE id = ?')
    .get(id) as { id: string; name: string; vars_json: string } | undefined;

  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    variables: JSON.parse(row.vars_json) as KeyValueRow[],
  };
};

export const createEnvironment = (name: string): Environment => {
  const env: Environment = { id: crypto.randomUUID(), name, variables: [] };
  getDb()
    .prepare('INSERT INTO environments (id, name, vars_json, created_at) VALUES (?, ?, ?, ?)')
    .run(env.id, env.name, '[]', Date.now());
  return env;
};

export const updateEnvironment = (env: Environment): void => {
  getDb()
    .prepare('UPDATE environments SET name = ?, vars_json = ? WHERE id = ?')
    .run(env.name, JSON.stringify(env.variables), env.id);
};

export const deleteEnvironment = (id: string): void => {
  getDb().prepare('DELETE FROM environments WHERE id = ?').run(id);
};
// ─── Global Variables ───────────────────────────────────────────────────────────────────

export const getGlobalVariables = (): KeyValueRow[] => {
  const row = getDb()
    .prepare("SELECT vars_json FROM global_variables WHERE id = 'singleton'")
    .get() as { vars_json: string } | undefined;
  return row ? (JSON.parse(row.vars_json) as KeyValueRow[]) : [];
};

export const setGlobalVariables = (variables: KeyValueRow[]): void => {
  getDb()
    .prepare(`INSERT INTO global_variables (id, vars_json) VALUES ('singleton', ?)
              ON CONFLICT(id) DO UPDATE SET vars_json = excluded.vars_json`)
    .run(JSON.stringify(variables));
};
// ─── History ──────────────────────────────────────────────────────────────────

const HISTORY_PAGE_DEFAULT = 50;

const withEncryptedAuth = <T extends Omit<ExecuteRequestInput, 'requestId'>>(
  ownerId: string,
  request: T,
): T => ({
  ...request,
  auth: encryptAuthSecrets(ownerId, request.auth),
});

const withDecryptedAuth = <T extends Omit<ExecuteRequestInput, 'requestId'>>(
  request: T,
): T => ({
  ...request,
  auth: decryptAuthSecrets(request.auth),
});

export const addHistoryEntry = (
  request: Omit<ExecuteRequestInput, 'requestId'>,
  response: ExecuteRequestResult,
): HistoryEntry => {
  const entry: HistoryEntry = {
    id: crypto.randomUUID(),
    request,
    response,
    sentAt: Date.now(),
  };

  const encryptedRequest = withEncryptedAuth(entry.id, request);

  withHistoryRecovery(() => {
    const db = getDb();
    db.prepare('INSERT INTO history (id, request_json, response_json, sent_at) VALUES (?, ?, ?, ?)')
      .run(entry.id, JSON.stringify(encryptedRequest), JSON.stringify(entry.response), entry.sentAt);

    // Prune history to 2000 most recent entries to prevent unbounded growth
    const total = (db.prepare('SELECT COUNT(*) as n FROM history').get() as { n: number }).n;
    if (total > 2000) {
      db.prepare(
        `DELETE FROM history WHERE id IN (
         SELECT id FROM history ORDER BY sent_at ASC LIMIT ?
       )`,
      ).run(total - 2000);
    }
  }, undefined);

  return entry;
};

export const listHistory = (): HistoryEntry[] => {
  return withHistoryRecovery(() => {
    const rows = getDb()
      .prepare(
        'SELECT id, request_json, response_json, sent_at FROM history ORDER BY sent_at DESC LIMIT 200',
      )
      .all() as { id: string; request_json: string; response_json: string; sent_at: number }[];

    return rows.map((r) => ({
      id: r.id,
      request: withDecryptedAuth(JSON.parse(r.request_json) as Omit<ExecuteRequestInput, 'requestId'>),
      response: JSON.parse(r.response_json) as ExecuteRequestResult,
      sentAt: r.sent_at,
    }));
  }, [] as HistoryEntry[]);
};

export const listHistoryPage = (
  limit = HISTORY_PAGE_DEFAULT,
  offset = 0,
): HistoryPage => {
  return withHistoryRecovery(() => {
    const db = getDb();
    const total = (db.prepare('SELECT COUNT(*) as n FROM history').get() as { n: number }).n;
    const rows = db
      .prepare(
        'SELECT id, request_json, response_json, sent_at FROM history ORDER BY sent_at DESC LIMIT ? OFFSET ?',
      )
      .all(limit, offset) as {
      id: string;
      request_json: string;
      response_json: string;
      sent_at: number;
    }[];

    const entries: HistoryEntry[] = rows.map((r) => ({
      id: r.id,
      request: withDecryptedAuth(JSON.parse(r.request_json) as Omit<ExecuteRequestInput, 'requestId'>),
      response: JSON.parse(r.response_json) as ExecuteRequestResult,
      sentAt: r.sent_at,
    }));

    return { entries, total, hasMore: offset + limit < total };
  }, { entries: [], total: 0, hasMore: false });
};

export const deleteHistoryEntry = (id: string): void => {
  getDb().prepare('DELETE FROM history WHERE id = ?').run(id);
  deleteRequestSecrets(id);
};

export const clearHistory = (): void => {
  const ids = getDb().prepare('SELECT id FROM history').all() as { id: string }[];
  getDb().prepare('DELETE FROM history').run();
  for (const { id } of ids) deleteRequestSecrets(id);
};
