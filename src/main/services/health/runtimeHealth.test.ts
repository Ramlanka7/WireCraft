import { describe, expect, it, vi } from 'vitest';
import { runStartupHealthChecks, withHistoryRecovery } from './runtimeHealth.js';

vi.mock('../db/database.js', () => ({
  getDb: vi.fn(),
}));

vi.mock('../observability/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('withHistoryRecovery', () => {
  it('returns fallback when operation throws', () => {
    const value = withHistoryRecovery(() => {
      throw new Error('db locked');
    }, 'fallback');

    expect(value).toBe('fallback');
  });
});

describe('runStartupHealthChecks', () => {
  it('throws when quick_check fails', async () => {
    const { getDb } = await import('../db/database.js');
    vi.mocked(getDb).mockReturnValue({
      pragma: vi.fn((statement: string) => {
        if (statement === 'quick_check') return 'corrupt';
        return 'ok';
      }),
      prepare: vi.fn(),
    } as unknown as ReturnType<typeof getDb>);

    expect(() => runStartupHealthChecks()).toThrow(/quick_check failed/i);
  });
});
