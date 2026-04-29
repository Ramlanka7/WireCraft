import { describe, expect, it } from 'vitest';
import { _test } from './logger.js';

describe('logger redaction', () => {
  it('redacts sensitive fields recursively', () => {
    const input = {
      token: 'abc',
      nested: {
        password: 'secret',
        headers: {
          Authorization: 'Bearer t',
        },
      },
    };

    const sanitized = _test.sanitizeObject(input) as {
      token: string;
      nested: { password: string; headers: { Authorization: string } };
    };

    expect(sanitized.token).toBe('[REDACTED]');
    expect(sanitized.nested.password).toBe('[REDACTED]');
    expect(sanitized.nested.headers.Authorization).toBe('[REDACTED]');
  });
});
