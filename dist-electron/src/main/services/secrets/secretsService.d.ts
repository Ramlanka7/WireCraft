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
/** Encrypt and persist a secret.  Call with the same id to rotate the value. */
export declare const storeSecret: (id: string, plaintext: string) => void;
/** Decrypt and return a secret, or '' if the id is unknown. */
export declare const loadSecret: (id: string) => string;
/** Remove a persisted secret.  No-op if the id is unknown. */
export declare const deleteSecret: (id: string) => void;
export declare const makeRef: (id: string) => string;
export declare const isRef: (val: string) => boolean;
export declare const refId: (val: string) => string;
import type { AuthConfig } from '../../../shared/contracts/ipc.js';
/**
 * Replace auth secret values with encrypted DB references.
 * Call once per string `savedRequestId` so the IDs are deterministic and
 * an UPSERT on resave automatically rotates the previously stored secret.
 */
export declare const encryptAuthSecrets: (requestId: string, auth: AuthConfig) => AuthConfig;
/** Resolve every __ref__ back to plaintext before returning to the renderer. */
export declare const decryptAuthSecrets: (auth: AuthConfig) => AuthConfig;
/** Delete all secrets associated with a saved request. */
export declare const deleteRequestSecrets: (requestId: string) => void;
