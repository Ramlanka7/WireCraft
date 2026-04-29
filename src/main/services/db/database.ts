import Database from 'better-sqlite3';
import { app } from 'electron';
import path from 'node:path';

let db: Database.Database | null = null;

// ─── Migrations ───────────────────────────────────────────────────────────────
// Each function migrates from version (index) → (index + 1).
// Rules:
//   • Every statement must be idempotent (use IF NOT EXISTS / ADD COLUMN guards).
//   • Never drop or rename existing columns — add new ones only.
//   • Never re-number or delete a migration that has shipped.

const MIGRATIONS: Array<(db: Database.Database) => void> = [
  // v0 → v1: bootstrap versioned schema
  (db) => {
    // Base tables — safe to re-run on a fresh install or an unversioned upgrade
    db.exec(`
      CREATE TABLE IF NOT EXISTS collections (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_requests (
        id            TEXT PRIMARY KEY,
        name          TEXT NOT NULL,
        collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
        request_json  TEXT NOT NULL,
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS history (
        id            TEXT PRIMARY KEY,
        request_json  TEXT NOT NULL,
        response_json TEXT NOT NULL,
        sent_at       INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS environments (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        vars_json  TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS secrets (
        id    TEXT PRIMARY KEY,
        value BLOB NOT NULL
      );
    `);

    // In-field upgrades for existing installations that predate this migration
    const collCols = db.prepare('PRAGMA table_info(collections)').all() as { name: string }[];
    if (!collCols.find((c) => c.name === 'parent_id')) {
      db.exec(
        'ALTER TABLE collections ADD COLUMN parent_id TEXT REFERENCES collections(id) ON DELETE SET NULL',
      );
    }
  },

  // v1 → v2: collection-level variables + global variables store
  (db) => {
    const collCols = db.prepare('PRAGMA table_info(collections)').all() as { name: string }[];
    if (!collCols.find((c) => c.name === 'vars_json')) {
      db.exec(`ALTER TABLE collections ADD COLUMN vars_json TEXT NOT NULL DEFAULT '[]'`);
    }

    db.exec(`
      CREATE TABLE IF NOT EXISTS global_variables (
        id        TEXT PRIMARY KEY DEFAULT 'singleton',
        vars_json TEXT NOT NULL DEFAULT '[]'
      );

      INSERT OR IGNORE INTO global_variables (id, vars_json) VALUES ('singleton', '[]');
    `);
  },

  // v2 → v3: performance indexes for common read paths
  (db) => {
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_saved_requests_updated_at
        ON saved_requests(updated_at DESC);

      CREATE INDEX IF NOT EXISTS idx_saved_requests_collection_id
        ON saved_requests(collection_id);

      CREATE INDEX IF NOT EXISTS idx_history_sent_at
        ON history(sent_at DESC);
    `);
  },
];

const CURRENT_VERSION = MIGRATIONS.length;

const runMigrations = (db: Database.Database): void => {
  const version = (db.pragma('user_version', { simple: true }) as number) ?? 0;
  if (version >= CURRENT_VERSION) return;

  const migrate = db.transaction(() => {
    for (let v = version; v < CURRENT_VERSION; v++) {
      MIGRATIONS[v]!(db);
      db.pragma(`user_version = ${v + 1}`);
    }
  });

  migrate();
};

export const getDb = (): Database.Database => {
  if (db) return db;

  const dbPath = path.join(app.getPath('userData'), 'wirecraft.db');
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  runMigrations(db);

  return db;
};

