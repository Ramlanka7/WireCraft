import type Database from 'better-sqlite3';
import { getDb } from '../db/database.js';
import { logger } from '../observability/logger.js';

const ensureRequiredTables = (db: Database.Database): void => {
  const rows = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all() as { name: string }[];
  const present = new Set(rows.map((r) => r.name));
  const required = ['collections', 'saved_requests', 'history', 'environments', 'secrets', 'global_variables'];
  for (const table of required) {
    if (!present.has(table)) {
      throw new Error(`Missing required table: ${table}`);
    }
  }
};

export const runStartupHealthChecks = (): void => {
  const db = getDb();
  const quickCheck = db.pragma('quick_check', { simple: true }) as string;
  if (quickCheck !== 'ok') {
    throw new Error(`SQLite quick_check failed: ${quickCheck}`);
  }

  ensureRequiredTables(db);
  db.pragma('wal_checkpoint(PASSIVE)');

  logger.info('health.startup.ok', {
    quickCheck,
    journalMode: db.pragma('journal_mode', { simple: true }),
    foreignKeys: db.pragma('foreign_keys', { simple: true }),
  });
};

export const withHistoryRecovery = <T>(operation: () => T, fallback: T): T => {
  try {
    return operation();
  } catch (error) {
    logger.error('health.history.recovery.invoked', {
      error: error instanceof Error ? error.message : String(error),
    });

    try {
      const db = getDb();
      db.exec('BEGIN IMMEDIATE; ROLLBACK;');
      db.pragma('wal_checkpoint(TRUNCATE)');
    } catch (recoveryError) {
      logger.error('health.history.recovery.failed', {
        error: recoveryError instanceof Error ? recoveryError.message : String(recoveryError),
      });
    }

    return fallback;
  }
};
