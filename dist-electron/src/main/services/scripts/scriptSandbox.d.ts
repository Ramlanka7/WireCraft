/**
 * P2 — isolated script execution using Node.js `vm` module.
 *
 * Scripts run inside a V8 context with no access to Node.js built-ins or the
 * file system.  They communicate with the host via a `pm` object that mirrors
 * a small subset of the Postman sandbox API, plus a plain `env` bag and
 * `console.log` output capture.
 *
 * Pre-request scripts can read / write `pm.environment` variables.
 * Post-response scripts can additionally read `pm.response`.
 *
 * Security note: Node's `vm` module is NOT a secure sandbox — a determined
 * attacker can escape via prototype chains.  We apply two layers of defence:
 *  1. Static pattern rejection before evaluation.
 *  2. Removal of dangerous globals from the context before the script runs.
 * For untrusted third-party scripts, migrate to `isolated-vm` or a worker.
 */
export interface ScriptContext {
    env: Record<string, string>;
    request: null;
    response: {
        status: number;
        body: string;
    } | null;
}
export interface ScriptResult extends ScriptContext {
    logs: string[];
}
export declare const runScript: (script: string, ctx: ScriptContext, timeoutMs?: number) => Promise<ScriptResult>;
