type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const SECRET_KEY_PATTERN = /(authorization|token|secret|password|apikey|api_key|cookie|set-cookie|x-api-key)/i;
const REDACTED = '[REDACTED]';

const redactValue = (key: string, value: unknown): unknown => {
  if (SECRET_KEY_PATTERN.test(key)) return REDACTED;
  if (typeof value === 'string' && value.length > 4096) return `${value.slice(0, 4096)}...[truncated]`;
  return value;
};

const sanitizeObject = (value: unknown, parentKey = ''): unknown => {
  if (value === null || value === undefined) return value;

  if (Array.isArray(value)) {
    return value.map((entry) => sanitizeObject(entry, parentKey));
  }

  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_PATTERN.test(k)) {
        output[k] = REDACTED;
      } else {
        output[k] = sanitizeObject(redactValue(k, v), k);
      }
    }
    return output;
  }

  return redactValue(parentKey, value);
};

const emit = (level: LogLevel, event: string, meta?: Record<string, unknown>): void => {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta ? { meta: sanitizeObject(meta) } : {}),
  };

  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
    return;
  }
  if (level === 'warn') {
    console.warn(line);
    return;
  }
  console.log(line);
};

export const logger = {
  debug: (event: string, meta?: Record<string, unknown>): void => emit('debug', event, meta),
  info: (event: string, meta?: Record<string, unknown>): void => emit('info', event, meta),
  warn: (event: string, meta?: Record<string, unknown>): void => emit('warn', event, meta),
  error: (event: string, meta?: Record<string, unknown>): void => emit('error', event, meta),
};

export const _test = {
  sanitizeObject,
  redactValue,
};
