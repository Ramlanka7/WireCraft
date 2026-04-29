import { describe, expect, it } from 'vitest';
import { mapNetworkError } from './executeRequest.js';

describe('mapNetworkError', () => {
  it('maps common network codes to actionable messages', () => {
    expect(mapNetworkError(Object.assign(new Error('x'), { code: 'ENOTFOUND' }))).toBe('DNS lookup failed (host not found)');
    expect(mapNetworkError(Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))).toBe('Connection refused by remote host');
    expect(mapNetworkError(Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBe('Connection was reset by peer');
    expect(mapNetworkError(Object.assign(new Error('x'), { code: 'ETIMEDOUT' }))).toBe('Connection timed out');
    expect(mapNetworkError(Object.assign(new Error('x'), { code: 'CERT_HAS_EXPIRED' }))).toBe('TLS certificate validation failed');
  });

  it('falls back to the original error message', () => {
    expect(mapNetworkError(new Error('socket broke'))).toBe('socket broke');
  });
});
