export declare const logger: {
    debug: (event: string, meta?: Record<string, unknown>) => void;
    info: (event: string, meta?: Record<string, unknown>) => void;
    warn: (event: string, meta?: Record<string, unknown>) => void;
    error: (event: string, meta?: Record<string, unknown>) => void;
};
export declare const _test: {
    sanitizeObject: (value: unknown, parentKey?: string) => unknown;
    redactValue: (key: string, value: unknown) => unknown;
};
