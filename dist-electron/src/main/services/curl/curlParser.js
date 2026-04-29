/**
 * P1 — cURL import and export.
 *
 * Import:  parse a cURL command string → partial ExecuteRequestInput
 * Export:  ExecuteRequestInput → cURL command string (copy-as-cURL)
 */
// ─── Tokeniser ────────────────────────────────────────────────────────────────
/** Split a cURL command into an argv-style token array. */
const tokenise = (input) => {
    const tokens = [];
    let current = '';
    let inSingle = false;
    let inDouble = false;
    let i = 0;
    const src = input.replace(/\\\n/g, ' ').trim();
    while (i < src.length) {
        const ch = src[i];
        if (ch === "'" && !inDouble) {
            inSingle = !inSingle;
            i++;
            continue;
        }
        if (ch === '"' && !inSingle) {
            inDouble = !inDouble;
            i++;
            continue;
        }
        if (ch === '\\' && inDouble) {
            current += src[++i] ?? '';
            i++;
            continue;
        }
        if (!inSingle && !inDouble && /\s/.test(ch)) {
            if (current.length) {
                tokens.push(current);
                current = '';
            }
            i++;
            continue;
        }
        current += ch;
        i++;
    }
    if (current.length)
        tokens.push(current);
    return tokens;
};
/** Simple unique-id helper (not crypto-grade, just for KeyValueRow.id). */
const uid = () => `row-${Math.random().toString(36).slice(2)}`;
// ─── Import ───────────────────────────────────────────────────────────────────
export const parseCurl = (curlCommand) => {
    const tokens = tokenise(curlCommand);
    if (!tokens.length)
        return {};
    // consume leading 'curl'
    if (tokens[0]?.toLowerCase() === 'curl')
        tokens.shift();
    let url = '';
    let method;
    let rawBody;
    let timeoutMs;
    const headerRows = [];
    const i_ref = { i: 0 };
    const peek = () => tokens[i_ref.i];
    const next = () => tokens[i_ref.i++];
    while (i_ref.i < tokens.length) {
        const tok = next();
        // URL (positional or --url)
        if (tok === '--url') {
            url = next();
            continue;
        }
        // Method
        if (tok === '-X' || tok === '--request') {
            method = next().toUpperCase();
            continue;
        }
        // Headers
        if (tok === '-H' || tok === '--header') {
            const raw = next();
            const colon = raw.indexOf(':');
            if (colon > 0) {
                headerRows.push({
                    id: uid(),
                    key: raw.slice(0, colon).trim(),
                    value: raw.slice(colon + 1).trim(),
                    enabled: true,
                });
            }
            continue;
        }
        // Body
        if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii'].includes(tok)) {
            rawBody = next();
            continue;
        }
        if (tok === '--json') {
            rawBody = next();
            const hasCT = headerRows.some((h) => h.key.toLowerCase() === 'content-type');
            if (!hasCT)
                headerRows.push({ id: uid(), key: 'Content-Type', value: 'application/json', enabled: true });
            continue;
        }
        // max-time → timeout
        if (tok === '--max-time' || tok === '-m') {
            // value is seconds
            const secs = parseFloat(next());
            if (!isNaN(secs)) {
                timeoutMs = Math.round(secs * 1000);
            }
            continue;
        }
        // Positional URL (ignore flags we don't recognise but consume their values)
        if (!tok.startsWith('-') && !url) {
            url = tok;
            continue;
        }
        // Skip unknown flags that take a value
        if (tok.startsWith('--') && peek() && !peek().startsWith('-')) {
            next();
            continue;
        }
        if (tok.startsWith('-') && tok.length === 2 && peek() && !peek().startsWith('-')) {
            next();
            continue;
        }
    }
    const result = {};
    if (timeoutMs !== undefined)
        result.timeoutMs = timeoutMs;
    if (url) {
        try {
            const parsed = new URL(url);
            // Extract query params from URL
            const queryParams = [];
            for (const [k, v] of parsed.searchParams.entries()) {
                queryParams.push({ id: uid(), key: k, value: v, enabled: true });
                parsed.searchParams.delete(k);
            }
            result.url = parsed.origin + parsed.pathname;
            if (queryParams.length)
                result.queryParams = queryParams;
        }
        catch {
            result.url = url;
        }
    }
    if (method)
        result.method = method;
    else if (rawBody)
        result.method = 'POST';
    if (headerRows.length)
        result.headers = headerRows;
    if (rawBody !== undefined) {
        const ct = headerRows.find((h) => h.key.toLowerCase() === 'content-type')?.value ?? '';
        let bodyType = 'raw';
        if (ct.includes('application/json'))
            bodyType = 'json';
        else if (ct.includes('application/x-www-form-urlencoded'))
            bodyType = 'form';
        result.bodyType = bodyType;
        result.body = rawBody;
    }
    // Detect Authorization header → auth config
    const authHeader = headerRows.find((h) => h.key.toLowerCase() === 'authorization');
    if (authHeader) {
        const val = authHeader.value;
        if (val.startsWith('Bearer ')) {
            result.auth = { type: 'bearer', token: val.slice(7) };
            result.headers = (result.headers ?? []).filter((h) => h.id !== authHeader.id);
        }
        else if (val.startsWith('Basic ')) {
            try {
                const decoded = Buffer.from(val.slice(6), 'base64').toString('utf8');
                const sep = decoded.indexOf(':');
                result.auth = {
                    type: 'basic',
                    username: decoded.slice(0, sep),
                    password: decoded.slice(sep + 1),
                };
                result.headers = (result.headers ?? []).filter((h) => h.id !== authHeader.id);
            }
            catch { /* leave in headers */ }
        }
    }
    return result;
};
// ─── Export ───────────────────────────────────────────────────────────────────
const quote = (val) => `'${val.replace(/'/g, "'\\''")}'`;
export const toCurl = (input) => {
    const parts = ['curl'];
    // Method
    if (input.method !== 'GET')
        parts.push('-X', input.method);
    // Build URL with query params
    let url = input.url;
    const enabledParams = input.queryParams.filter((r) => r.enabled && r.key.trim());
    if (enabledParams.length) {
        try {
            const u = new URL(input.url);
            for (const p of enabledParams)
                u.searchParams.append(p.key, p.value);
            url = u.toString();
        }
        catch {
            const qs = enabledParams
                .map((p) => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`)
                .join('&');
            url = `${input.url}${input.url.includes('?') ? '&' : '?'}${qs}`;
        }
    }
    parts.push(quote(url));
    // Auth → header
    const authHeaders = [];
    if (input.auth.type === 'bearer') {
        authHeaders.push(`Authorization: Bearer ${input.auth.token}`);
    }
    else if (input.auth.type === 'basic') {
        const encoded = Buffer.from(`${input.auth.username}:${input.auth.password}`, 'utf8').toString('base64');
        authHeaders.push(`Authorization: Basic ${encoded}`);
    }
    else if (input.auth.type === 'apikey' && input.auth.placement === 'header') {
        authHeaders.push(`${input.auth.key}: ${input.auth.value}`);
    }
    for (const h of authHeaders)
        parts.push('-H', quote(h));
    // Explicit headers
    for (const h of input.headers.filter((r) => r.enabled && r.key.trim())) {
        parts.push('-H', quote(`${h.key}: ${h.value}`));
    }
    // Body
    if (input.bodyType === 'form') {
        for (const f of input.formFields.filter((r) => r.enabled && r.key.trim())) {
            parts.push('--data-urlencode', quote(`${f.key}=${f.value}`));
        }
    }
    else if (input.bodyType === 'multipart') {
        for (const f of input.formFields.filter((r) => r.enabled && r.key.trim())) {
            parts.push('-F', quote(`${f.key}=${f.value}`));
        }
    }
    else if (input.bodyType !== 'none' && input.body) {
        parts.push('--data', quote(input.body));
    }
    // Timeout
    if (input.timeoutMs)
        parts.push('--max-time', String(input.timeoutMs / 1000));
    // SSL
    if (input.sslVerify === false)
        parts.push('--insecure');
    // Redirects
    if (input.followRedirects !== false)
        parts.push('-L');
    return parts.join(' \\\n  ');
};
