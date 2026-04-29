import { type ExecuteRequestInput, type ExecuteRequestResult } from '../../../shared/contracts/ipc.js';
export declare const mapNetworkError: (error: unknown) => string;
export declare const inflightControllers: Map<string, AbortController>;
export declare const executeHttpRequest: (rawInput: ExecuteRequestInput, envVars?: Record<string, string>) => Promise<ExecuteRequestResult>;
