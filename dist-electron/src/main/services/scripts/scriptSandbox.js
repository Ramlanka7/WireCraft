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
import vm from 'node:vm';
// ─── Static pattern blocklist ─────────────────────────────────────────────────
/**
 * Patterns that are commonly used to escape the vm sandbox.
 * Reject the script before it ever reaches V8 if any of these match.
 */
const DANGEROUS_PATTERNS = [
    /require\s*\(/,
    /import\s*\(/,
    /process\s*\./,
    /global\s*\./,
    /globalThis\s*(\.|(?:\[))/,
    /Buffer\s*\./,
    /__proto__/,
    /\bconstructor\s*\[/, // obj.constructor['constructor']
    /\bFunction\s*\(/, // Function('return process')()
    /\beval\s*\(/,
];
const rejectIfDangerous = (script) => {
    for (const pattern of DANGEROUS_PATTERNS) {
        if (pattern.test(script)) {
            throw new Error(`Script rejected: contains a potentially unsafe pattern (${pattern.source.slice(0, 40)}). ` +
                `Remove access to process, require, global, constructor, Function, or eval.`);
        }
    }
};
export const runScript = async (script, ctx, timeoutMs = 3_000) => {
    const logs = [];
    let hasFailures = false;
    const envCopy = { ...ctx.env };
    // Static safety check — reject obviously dangerous scripts before V8 sees them
    try {
        rejectIfDangerous(script);
    }
    catch (err) {
        hasFailures = true;
        logs.push(`[script error] ${err instanceof Error ? err.message : String(err)}`);
        logs.push('[script status] failed');
        return { env: envCopy, request: null, response: ctx.response, logs };
    }
    const sandbox = {
        console: {
            log: (...args) => logs.push(args.map(String).join(' ')),
            error: (...args) => logs.push(`[error] ${args.map(String).join(' ')}`),
        },
        env: envCopy,
        pm: {
            environment: {
                get: (key) => envCopy[key] ?? '',
                set: (key, value) => { envCopy[key] = String(value); },
                unset: (key) => { delete envCopy[key]; },
            },
            variables: {
                get: (key) => envCopy[key] ?? '',
                set: (key, value) => { envCopy[key] = String(value); },
            },
            response: ctx.response
                ? {
                    code: ctx.response.status,
                    status: ctx.response.status,
                    text: () => ctx.response.body,
                    json: () => {
                        try {
                            return JSON.parse(ctx.response.body);
                        }
                        catch {
                            return null;
                        }
                    },
                }
                : undefined,
            test: (name, fn) => {
                try {
                    fn();
                }
                catch (error) {
                    hasFailures = true;
                    logs.push(`[test failed] ${name}: ${error instanceof Error ? error.message : String(error)}`);
                }
            },
            expect: (val) => ({
                to: {
                    equal: (expected) => { if (val !== expected)
                        throw new Error(`Expected ${String(expected)}, got ${String(val)}`); },
                    be: { ok: () => { if (!val)
                            throw new Error('Expected truthy value'); } },
                },
            }),
        },
    };
    const context = vm.createContext(sandbox);
    // Harden the context: null out well-known escape hatches that vm exposes
    vm.runInContext(`(function hardened() {
      const noop = undefined;
      // Prevent reaching Node globals through the prototype chain
      Object.defineProperty(globalThis, 'global',      { value: noop, writable: false, configurable: false });
      Object.defineProperty(globalThis, 'process',     { value: noop, writable: false, configurable: false });
      Object.defineProperty(globalThis, 'require',     { value: noop, writable: false, configurable: false });
      Object.defineProperty(globalThis, 'Buffer',      { value: noop, writable: false, configurable: false });
      Object.defineProperty(globalThis, 'fetch',       { value: noop, writable: false, configurable: false });
      Object.defineProperty(globalThis, 'XMLHttpRequest', { value: noop, writable: false, configurable: false });
    })()`, context, { timeout: 500 });
    try {
        const result = vm.runInContext(script, context, {
            timeout: timeoutMs,
            displayErrors: true,
        });
        if (result instanceof Promise)
            await result;
    }
    catch (err) {
        hasFailures = true;
        logs.push(`[script error] ${err instanceof Error ? err.message : String(err)}`);
    }
    if (hasFailures) {
        logs.push('[script status] failed');
    }
    return { env: envCopy, request: null, response: ctx.response, logs };
};
