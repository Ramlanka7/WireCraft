/**
 * P1 — cURL import and export.
 *
 * Import:  parse a cURL command string → partial ExecuteRequestInput
 * Export:  ExecuteRequestInput → cURL command string (copy-as-cURL)
 */
import type { ExecuteRequestInput } from '../../../shared/contracts/ipc.js';
export declare const parseCurl: (curlCommand: string) => Partial<Omit<ExecuteRequestInput, "requestId">>;
export declare const toCurl: (input: Omit<ExecuteRequestInput, "requestId">) => string;
