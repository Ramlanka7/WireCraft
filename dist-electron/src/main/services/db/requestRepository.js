import { getDb } from './database.js';
import { encryptAuthSecrets, decryptAuthSecrets, deleteRequestSecrets, } from '../secrets/secretsService.js';
import { withHistoryRecovery } from '../health/runtimeHealth.js';
// ─── Collections ─────────────────────────────────────────────────────────────
export const listCollections = () => {
    const rows = getDb()
        .prepare('SELECT id, name, parent_id, vars_json, created_at FROM collections ORDER BY created_at ASC')
        .all();
    return rows.map((r) => ({
        id: r.id,
        name: r.name,
        parentId: r.parent_id,
        variables: JSON.parse(r.vars_json ?? '[]'),
        createdAt: r.created_at,
    }));
};
export const createCollection = (name, parentId) => {
    const collection = {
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
export const updateCollectionVariables = (collectionId, variables) => {
    getDb()
        .prepare('UPDATE collections SET vars_json = ? WHERE id = ?')
        .run(JSON.stringify(variables), collectionId);
};
export const renameCollection = (id, name) => {
    getDb().prepare('UPDATE collections SET name = ? WHERE id = ?').run(name, id);
};
export const deleteCollection = (id) => {
    getDb().prepare('DELETE FROM collections WHERE id = ?').run(id);
};
export const saveRequest = (input) => {
    const now = Date.now();
    const db = getDb();
    const existing = input.id
        ? db.prepare('SELECT created_at FROM saved_requests WHERE id = ?').get(input.id)
        : undefined;
    const id = input.id ?? crypto.randomUUID();
    // Encrypt auth secrets and store as refs
    const encryptedRequest = {
        ...input.request,
        auth: encryptAuthSecrets(id, input.request.auth),
    };
    const saved = {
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
  `).run(saved.id, saved.name, saved.collectionId ?? null, JSON.stringify(encryptedRequest), saved.createdAt, saved.updatedAt);
    return saved;
};
const rowToSavedRequest = (r) => {
    const raw = JSON.parse(r.request_json);
    return {
        id: r.id,
        name: r.name,
        collectionId: r.collection_id,
        request: { ...raw, auth: decryptAuthSecrets(raw.auth) },
        createdAt: r.created_at,
        updatedAt: r.updated_at,
    };
};
export const listSavedRequests = () => {
    const rows = getDb()
        .prepare('SELECT id, name, collection_id, request_json, created_at, updated_at FROM saved_requests ORDER BY updated_at DESC')
        .all();
    return rows.map(rowToSavedRequest);
};
export const deleteSavedRequest = (id) => {
    getDb().prepare('DELETE FROM saved_requests WHERE id = ?').run(id);
    deleteRequestSecrets(id);
};
export const duplicateSavedRequest = (id) => {
    const original = getDb()
        .prepare('SELECT id, name, collection_id, request_json, created_at, updated_at FROM saved_requests WHERE id = ?')
        .get(id);
    if (!original)
        throw new Error(`Request ${id} not found`);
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
export const moveSavedRequest = (id, collectionId) => {
    getDb()
        .prepare('UPDATE saved_requests SET collection_id = ?, updated_at = ? WHERE id = ?')
        .run(collectionId ?? null, Date.now(), id);
};
export const searchRequests = (query) => {
    if (!query.trim())
        return listSavedRequests();
    const pattern = `%${query.replace(/[%_]/g, '\\$&')}%`;
    const rows = getDb()
        .prepare(`SELECT id, name, collection_id, request_json, created_at, updated_at
       FROM saved_requests
       WHERE name LIKE ? ESCAPE '\\' OR request_json LIKE ? ESCAPE '\\'
       ORDER BY updated_at DESC
       LIMIT 100`)
        .all(pattern, pattern);
    return rows.map(rowToSavedRequest);
};
// ─── Environments ─────────────────────────────────────────────────────────────
export const listEnvironments = () => {
    const rows = getDb()
        .prepare('SELECT id, name, vars_json FROM environments ORDER BY created_at ASC')
        .all();
    return rows.map((r) => ({
        id: r.id,
        name: r.name,
        variables: JSON.parse(r.vars_json),
    }));
};
export const getEnvironment = (id) => {
    const row = getDb()
        .prepare('SELECT id, name, vars_json FROM environments WHERE id = ?')
        .get(id);
    if (!row)
        return null;
    return {
        id: row.id,
        name: row.name,
        variables: JSON.parse(row.vars_json),
    };
};
export const createEnvironment = (name) => {
    const env = { id: crypto.randomUUID(), name, variables: [] };
    getDb()
        .prepare('INSERT INTO environments (id, name, vars_json, created_at) VALUES (?, ?, ?, ?)')
        .run(env.id, env.name, '[]', Date.now());
    return env;
};
export const updateEnvironment = (env) => {
    getDb()
        .prepare('UPDATE environments SET name = ?, vars_json = ? WHERE id = ?')
        .run(env.name, JSON.stringify(env.variables), env.id);
};
export const deleteEnvironment = (id) => {
    getDb().prepare('DELETE FROM environments WHERE id = ?').run(id);
};
// ─── Global Variables ───────────────────────────────────────────────────────────────────
export const getGlobalVariables = () => {
    const row = getDb()
        .prepare("SELECT vars_json FROM global_variables WHERE id = 'singleton'")
        .get();
    return row ? JSON.parse(row.vars_json) : [];
};
export const setGlobalVariables = (variables) => {
    getDb()
        .prepare(`INSERT INTO global_variables (id, vars_json) VALUES ('singleton', ?)
              ON CONFLICT(id) DO UPDATE SET vars_json = excluded.vars_json`)
        .run(JSON.stringify(variables));
};
// ─── History ──────────────────────────────────────────────────────────────────
const HISTORY_PAGE_DEFAULT = 50;
const withEncryptedAuth = (ownerId, request) => ({
    ...request,
    auth: encryptAuthSecrets(ownerId, request.auth),
});
const withDecryptedAuth = (request) => ({
    ...request,
    auth: decryptAuthSecrets(request.auth),
});
export const addHistoryEntry = (request, response) => {
    const entry = {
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
        const total = db.prepare('SELECT COUNT(*) as n FROM history').get().n;
        if (total > 2000) {
            db.prepare(`DELETE FROM history WHERE id IN (
         SELECT id FROM history ORDER BY sent_at ASC LIMIT ?
       )`).run(total - 2000);
        }
    }, undefined);
    return entry;
};
export const listHistory = () => {
    return withHistoryRecovery(() => {
        const rows = getDb()
            .prepare('SELECT id, request_json, response_json, sent_at FROM history ORDER BY sent_at DESC LIMIT 200')
            .all();
        return rows.map((r) => ({
            id: r.id,
            request: withDecryptedAuth(JSON.parse(r.request_json)),
            response: JSON.parse(r.response_json),
            sentAt: r.sent_at,
        }));
    }, []);
};
export const listHistoryPage = (limit = HISTORY_PAGE_DEFAULT, offset = 0) => {
    return withHistoryRecovery(() => {
        const db = getDb();
        const total = db.prepare('SELECT COUNT(*) as n FROM history').get().n;
        const rows = db
            .prepare('SELECT id, request_json, response_json, sent_at FROM history ORDER BY sent_at DESC LIMIT ? OFFSET ?')
            .all(limit, offset);
        const entries = rows.map((r) => ({
            id: r.id,
            request: withDecryptedAuth(JSON.parse(r.request_json)),
            response: JSON.parse(r.response_json),
            sentAt: r.sent_at,
        }));
        return { entries, total, hasMore: offset + limit < total };
    }, { entries: [], total: 0, hasMore: false });
};
export const deleteHistoryEntry = (id) => {
    getDb().prepare('DELETE FROM history WHERE id = ?').run(id);
    deleteRequestSecrets(id);
};
export const clearHistory = () => {
    const ids = getDb().prepare('SELECT id FROM history').all();
    getDb().prepare('DELETE FROM history').run();
    for (const { id } of ids)
        deleteRequestSecrets(id);
};
