/**
 * OS keychain integration via Electron's safeStorage API.
 *
 * On macOS, values are encrypted with the OS Keychain (AES-256-GCM).
 * On Windows, they use DPAPI.
 * On Linux, they use the libsecret secret service if available.
 *
 * When encryption is unavailable (headless CI, sandboxed environments),
 * the raw UTF-8 bytes are stored as a plain BLOB.  This is a graceful
 * degradation — prefer shipping with a real desktop keychain.
 *
 * Secrets are stored in the `secrets` table created by the migration system.
 * Callers use deterministic IDs (e.g. `${savedRequestId}:bearer_token`)
 * so that an UPSERT on save automatically replaces the previous value.
 */

import { safeStorage } from 'electron';
import { getDb } from '../db/database.js';
import { logger } from '../observability/logger.js';

const STMT_UPSERT = `
  INSERT INTO secrets (id, value)
  VALUES (?, ?)
  ON CONFLICT(id) DO UPDATE SET value = excluded.value
`;

/**
 * Returns true when the OS keychain is available.
 * When it is not (headless CI, sandboxed Linux), secrets fall back to
 * plain-text storage with a console warning.  We never crash — degraded
 * security is better than a broken app.
 */
const isEncryptionAvailable = (): boolean => {
  const available = safeStorage.isEncryptionAvailable();
  if (!available) {
    logger.warn('secrets.encryption.unavailable', {
      message:
        'OS-backed encryption is unavailable. API secrets are stored as plain text in the local database.',
      platform: process.platform,
    });
  }
  return available;
};

/** Encrypt and persist a secret.  Call with the same id to rotate the value. */
export const storeSecret = (id: string, plaintext: string): void => {
  let payload: Buffer;
  if (isEncryptionAvailable()) {
    payload = safeStorage.encryptString(plaintext);
  } else {
    payload = Buffer.from(plaintext, 'utf8');
  }
  getDb().prepare(STMT_UPSERT).run(id, payload);
};

/** Decrypt and return a secret, or '' if the id is unknown. */
export const loadSecret = (id: string): string => {
  const row = getDb()
    .prepare('SELECT value FROM secrets WHERE id = ?')
    .get(id) as { value: Buffer } | undefined;
  if (!row) return '';
  if (isEncryptionAvailable()) {
    return safeStorage.decryptString(row.value);
  }
  return row.value.toString('utf8');
};

/** Remove a persisted secret.  No-op if the id is unknown. */
export const deleteSecret = (id: string): void => {
  getDb().prepare('DELETE FROM secrets WHERE id = ?').run(id);
};

// ─── Auth secret helpers ───────────────────────────────────────────────────────

const REF = '__ref__:';
export const makeRef = (id: string): string => `${REF}${id}`;
export const isRef   = (val: string): boolean => val.startsWith(REF);
export const refId   = (val: string): string  => val.slice(REF.length);

import type { AuthConfig } from '../../../shared/contracts/ipc.js';

/**
 * Replace auth secret values with encrypted DB references.
 * Call once per string `savedRequestId` so the IDs are deterministic and
 * an UPSERT on resave automatically rotates the previously stored secret.
 */
export const encryptAuthSecrets = (requestId: string, auth: AuthConfig): AuthConfig => {
  switch (auth.type) {
    case 'bearer': {
      const sid = `${requestId}:bearer_token`;
      storeSecret(sid, auth.token);
      return { type: 'bearer', token: makeRef(sid) };
    }
    case 'basic': {
      const sid = `${requestId}:basic_password`;
      storeSecret(sid, auth.password);
      return { type: 'basic', username: auth.username, password: makeRef(sid) };
    }
    case 'apikey': {
      const sid = `${requestId}:apikey_value`;
      storeSecret(sid, auth.value);
      return { ...auth, value: makeRef(sid) };
    }
    default:
      return auth;
  }
};

/** Resolve every __ref__ back to plaintext before returning to the renderer. */
export const decryptAuthSecrets = (auth: AuthConfig): AuthConfig => {
  switch (auth.type) {
    case 'bearer':
      return isRef(auth.token)
        ? { type: 'bearer', token: loadSecret(refId(auth.token)) }
        : auth;
    case 'basic':
      return isRef(auth.password)
        ? { type: 'basic', username: auth.username, password: loadSecret(refId(auth.password)) }
        : auth;
    case 'apikey':
      return isRef(auth.value) ? { ...auth, value: loadSecret(refId(auth.value)) } : auth;
    default:
      return auth;
  }
};

/** Delete all secrets associated with a saved request. */
export const deleteRequestSecrets = (requestId: string): void => {
  deleteSecret(`${requestId}:bearer_token`);
  deleteSecret(`${requestId}:basic_password`);
  deleteSecret(`${requestId}:apikey_value`);
};
