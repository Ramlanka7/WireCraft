import { performance } from 'node:perf_hooks';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Agent, fetch as undiciFetch, FormData as UndiciFormData } from 'undici';
import { runScript } from '../scripts/scriptSandbox.js';
import { logger } from '../observability/logger.js';
/** Maximum response body stored in memory / history (512 KB). */
const BODY_CAP = 512 * 1024;
/** Simple in-memory cookie jar keyed by origin (scheme+host+port). */
const cookieJar = new Map();
const cookieOrigin = (url) => `${url.protocol}//${url.host}`;
/** Parse a Set-Cookie header value and store in the jar. */
const storeCookie = (origin, header, requestUrl) => {
    const parts = header.split(';').map((p) => p.trim());
    const first = parts[0] ?? '';
    const eqIdx = first.indexOf('=');
    if (eqIdx <= 0)
        return;
    const name = first.slice(0, eqIdx).trim();
    const value = first.slice(eqIdx + 1).trim();
    let cookiePath = '/';
    let expires;
    let secure = false;
    let httpOnly = false;
    for (let i = 1; i < parts.length; i++) {
        const attr = parts[i].toLowerCase();
        if (attr.startsWith('path='))
            cookiePath = parts[i].slice(5) || '/';
        else if (attr.startsWith('max-age=')) {
            const secs = parseInt(parts[i].slice(8), 10);
            if (!isNaN(secs))
                expires = new Date(Date.now() + secs * 1000);
        }
        else if (attr.startsWith('expires=')) {
            const d = new Date(parts[i].slice(8));
            if (!isNaN(d.getTime()))
                expires = d;
        }
        else if (attr === 'secure')
            secure = true;
        else if (attr === 'httponly')
            httpOnly = true;
    }
    // Reject Secure cookies over plain HTTP
    if (secure && requestUrl.protocol !== 'https:')
        return;
    // Reject expired cookies
    if (expires && expires < new Date()) {
        const jar = cookieJar.get(origin);
        if (jar)
            jar.delete(name);
        return;
    }
    if (!cookieJar.has(origin))
        cookieJar.set(origin, new Map());
    cookieJar.get(origin).set(name, { name, value, path: cookiePath, expires, secure, httpOnly });
};
/** Build a Cookie header string for the given request URL. */
const buildCookieHeader = (requestUrl) => {
    const origin = cookieOrigin(requestUrl);
    const jar = cookieJar.get(origin);
    if (!jar)
        return '';
    const now = new Date();
    const cookies = [];
    for (const [name, entry] of jar) {
        if (entry.expires && entry.expires < now) {
            jar.delete(name);
            continue;
        }
        if (!requestUrl.pathname.startsWith(entry.path))
            continue;
        cookies.push(`${entry.name}=${entry.value}`);
    }
    return cookies.join('; ');
};
const applyEnabledEntries = (rows) => rows.filter((row) => row.enabled && row.key.trim().length > 0);
export const mapNetworkError = (error) => {
    if (!(error instanceof Error))
        return 'Unknown request failure';
    const withCode = error;
    switch (withCode.code) {
        case 'ENOTFOUND':
            return 'DNS lookup failed (host not found)';
        case 'ECONNREFUSED':
            return 'Connection refused by remote host';
        case 'ECONNRESET':
            return 'Connection was reset by peer';
        case 'ETIMEDOUT':
            return 'Connection timed out';
        case 'CERT_HAS_EXPIRED':
        case 'ERR_TLS_CERT_ALTNAME_INVALID':
        case 'UNABLE_TO_VERIFY_LEAF_SIGNATURE':
            return 'TLS certificate validation failed';
        default:
            return error.message;
    }
};
const appendQueryParams = (url, rows) => {
    for (const row of applyEnabledEntries(rows)) {
        url.searchParams.append(row.key, row.value);
    }
};
const buildHeaders = (rows) => {
    return applyEnabledEntries(rows).map((row) => [row.key, row.value]);
};
const concatChunks = (chunks, totalLength) => {
    const merged = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return merged;
};
const readResponseBody = async (response) => {
    if (!response.body) {
        return { body: '', byteLength: 0, truncated: false };
    }
    const reader = response.body.getReader();
    const chunks = [];
    let keptBytes = 0;
    let totalBytes = 0;
    while (true) {
        const { value, done } = await reader.read();
        if (done)
            break;
        if (!value)
            continue;
        totalBytes += value.byteLength;
        if (keptBytes < BODY_CAP) {
            const slice = value.subarray(0, Math.min(value.byteLength, BODY_CAP - keptBytes));
            if (slice.byteLength > 0) {
                chunks.push(slice);
                keptBytes += slice.byteLength;
            }
        }
    }
    const truncated = totalBytes > BODY_CAP;
    const body = new TextDecoder().decode(concatChunks(chunks, keptBytes))
        + (truncated ? '\n\n[… truncated at 512 KB …]' : '');
    return { body, byteLength: totalBytes, truncated };
};
// ─── Auth application (main-process side, uses Buffer for proper Unicode) ─────
const applyAuth = (input) => {
    const { auth } = input;
    if (auth.type === 'none')
        return input;
    const addHeader = (key, value) => ({
        ...input,
        headers: [
            ...input.headers,
            { id: `_auth_${Date.now()}`, key, value, enabled: true },
        ],
    });
    if (auth.type === 'bearer') {
        return addHeader('Authorization', `Bearer ${auth.token}`);
    }
    if (auth.type === 'basic') {
        // Buffer.from handles full Unicode credential strings correctly — no btoa() needed
        const encoded = Buffer.from(`${auth.username}:${auth.password}`, 'utf8').toString('base64');
        return addHeader('Authorization', `Basic ${encoded}`);
    }
    if (auth.type === 'apikey') {
        if (auth.placement === 'header')
            return addHeader(auth.key, auth.value);
        return {
            ...input,
            queryParams: [
                ...input.queryParams,
                { id: `_auth_${Date.now()}`, key: auth.key, value: auth.value, enabled: true },
            ],
        };
    }
    return input;
};
const addContentType = (headers, ct) => {
    const has = headers.some((h) => h.enabled && h.key.toLowerCase() === 'content-type');
    return has
        ? headers
        : [...headers, { id: '_ct', key: 'Content-Type', value: ct, enabled: true }];
};
/** Raw body mode → Content-Type mapping. */
const RAW_CONTENT_TYPES = {
    json: 'application/json',
    xml: 'application/xml',
    html: 'text/html',
    javascript: 'application/javascript',
    text: 'text/plain',
};
const buildBody = async (input) => {
    const { bodyType, body, formFields, headers } = input;
    if (bodyType === 'none')
        return { body: '', fetchBody: undefined, headers };
    if (bodyType === 'json') {
        return { body, fetchBody: body || undefined, headers: addContentType(headers, 'application/json') };
    }
    if (bodyType === 'raw') {
        const mode = input.rawBodyMode ?? 'text';
        const ct = RAW_CONTENT_TYPES[mode] ?? 'text/plain';
        const updatedHeaders = mode !== 'text' ? addContentType(headers, ct) : headers;
        return { body, fetchBody: body || undefined, headers: updatedHeaders };
    }
    if (bodyType === 'form') {
        const encoded = formFields
            .filter((r) => r.enabled && r.key.trim())
            .map((r) => `${encodeURIComponent(r.key)}=${encodeURIComponent(r.value)}`)
            .join('&');
        return {
            body: encoded,
            fetchBody: encoded || undefined,
            headers: addContentType(headers, 'application/x-www-form-urlencoded'),
        };
    }
    if (bodyType === 'multipart') {
        const fd = new UndiciFormData();
        for (const field of formFields) {
            if (!field.enabled || !field.key.trim())
                continue;
            if (field.fieldType === 'file' && field.filePath) {
                try {
                    const fileContent = await readFile(field.filePath);
                    const mimeType = field.fileContentType || 'application/octet-stream';
                    const blob = new Blob([fileContent], { type: mimeType });
                    fd.append(field.key, blob, field.fileName ?? path.basename(field.filePath));
                }
                catch {
                    // Fall back to empty text field if file cannot be read
                    fd.append(field.key, field.value || '');
                }
            }
            else {
                fd.append(field.key, field.value);
            }
        }
        // Do NOT set Content-Type — fetch sets it automatically with the boundary
        return { body: '[multipart form data]', fetchBody: fd, headers };
    }
    if (bodyType === 'graphql') {
        let variables;
        try {
            if (input.graphqlVariables?.trim())
                variables = JSON.parse(input.graphqlVariables);
        }
        catch { /* ignore invalid JSON */ }
        const gqlBody = JSON.stringify({ query: body, ...(variables !== undefined ? { variables } : {}) });
        return { body: gqlBody, fetchBody: gqlBody, headers: addContentType(headers, 'application/json') };
    }
    return { body, fetchBody: body || undefined, headers };
};
// ─── In-flight map ────────────────────────────────────────────────────────────
export const inflightControllers = new Map();
// ─── Main executor ────────────────────────────────────────────────────────────
export const executeHttpRequest = async (rawInput, envVars = {}) => {
    const startedAt = performance.now();
    logger.info('http.request.started', {
        requestId: rawInput.requestId,
        method: rawInput.method,
        url: rawInput.url,
    });
    // P2: run pre-request script (may mutate envVars in-place)
    let input = rawInput;
    if (input.preRequestScript?.trim()) {
        const ctx = await runScript(input.preRequestScript, { env: envVars, request: null, response: null });
        if (ctx.logs.some((line) => line.startsWith('[script error]') || line.startsWith('[test failed]'))) {
            return {
                ok: false,
                status: 0,
                statusText: ctx.logs.find((line) => line.startsWith('[script error]') || line.startsWith('[test failed]'))
                    ?.replace(/^\[[^\]]+\]\s*/, '') ?? 'Pre-request script failed',
                url: input.url,
                headers: [],
                body: '',
                truncated: false,
                metrics: [{ label: 'Duration', value: `${Math.round(performance.now() - startedAt)} ms` }],
            };
        }
        Object.assign(envVars, ctx.env);
    }
    // Apply auth (Unicode-safe in main process)
    input = applyAuth(input);
    // Build request body and finalize content-type headers
    const { fetchBody, headers: finalHeaders } = await buildBody(input);
    let requestUrl;
    try {
        requestUrl = new URL(input.url);
    }
    catch {
        logger.warn('http.request.invalid_url', {
            requestId: input.requestId,
            url: input.url,
        });
        return {
            ok: false,
            status: 0,
            statusText: 'Invalid request URL',
            url: input.url,
            headers: [],
            body: '',
            truncated: false,
            metrics: [{ label: 'Duration', value: '0 ms' }],
        };
    }
    appendQueryParams(requestUrl, input.queryParams);
    // Attach cookies from the jar
    const cookieHeader = buildCookieHeader(requestUrl);
    const headersWithCookies = cookieHeader
        ? [...finalHeaders, { id: '_cookie', key: 'Cookie', value: cookieHeader, enabled: true }]
        : finalHeaders;
    const headers = buildHeaders(headersWithCookies);
    const controller = new AbortController();
    inflightControllers.set(input.requestId, controller);
    const timeoutHandle = setTimeout(() => controller.abort('timeout'), input.timeoutMs);
    const sslVerify = input.sslVerify !== false; // default true
    const dispatcher = new Agent({
        connect: { rejectUnauthorized: sslVerify },
    });
    try {
        const response = await undiciFetch(requestUrl.toString(), {
            method: input.method,
            headers,
            body: input.method === 'GET' || input.method === 'HEAD'
                ? undefined
                : fetchBody,
            signal: controller.signal,
            redirect: input.followRedirects === false ? 'manual' : 'follow',
            dispatcher,
        });
        // Update cookie jar from Set-Cookie response headers
        const finalOrigin = cookieOrigin(new URL(response.url || requestUrl.toString()));
        for (const [name, value] of response.headers.entries()) {
            if (name.toLowerCase() === 'set-cookie') {
                storeCookie(finalOrigin, value, requestUrl);
            }
        }
        const completedAt = performance.now();
        const { body, byteLength, truncated } = await readResponseBody(response);
        const result = {
            ok: response.ok,
            status: response.status,
            statusText: response.statusText,
            url: response.url,
            headers: Array.from(response.headers.entries()),
            body,
            truncated,
            metrics: [
                { label: 'Duration', value: `${Math.round(completedAt - startedAt)} ms` },
                { label: 'Payload', value: `${byteLength} bytes${truncated ? ' (capped)' : ''}` },
            ],
        };
        // P2: post-response script
        if (input.postResponseScript?.trim()) {
            const scriptResult = await runScript(input.postResponseScript, {
                env: envVars,
                request: null,
                response: { status: result.status, body: result.body },
            });
            const scriptIssue = scriptResult.logs.find((line) => line.startsWith('[script error]') || line.startsWith('[test failed]'));
            if (scriptIssue) {
                result.metrics.push({
                    label: 'Post-response script',
                    value: scriptIssue.replace(/^\[[^\]]+\]\s*/, ''),
                });
            }
        }
        logger.info('http.request.completed', {
            requestId: input.requestId,
            method: input.method,
            url: requestUrl.toString(),
            status: result.status,
            ok: result.ok,
            durationMs: Math.round(completedAt - startedAt),
            truncated: result.truncated,
        });
        return result;
    }
    catch (error) {
        const completedAt = performance.now();
        const isCancelled = error instanceof Error && error.name === 'AbortError';
        const message = isCancelled
            ? controller.signal.reason === 'cancelled'
                ? 'Request was cancelled'
                : `Request timed out after ${input.timeoutMs} ms`
            : mapNetworkError(error);
        logger.warn('http.request.failed', {
            requestId: input.requestId,
            method: input.method,
            url: requestUrl.toString(),
            statusText: message,
        });
        return {
            ok: false,
            status: 0,
            statusText: message,
            url: requestUrl.toString(),
            headers: [],
            body: '',
            truncated: false,
            metrics: [{ label: 'Duration', value: `${Math.round(completedAt - startedAt)} ms` }],
        };
    }
    finally {
        clearTimeout(timeoutHandle);
        inflightControllers.delete(input.requestId);
        await dispatcher.close();
    }
};
