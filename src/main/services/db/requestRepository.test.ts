import { beforeEach, describe, expect, it, vi } from 'vitest';

const runInsert = vi.fn();
const runDelete = vi.fn();
const getSelect = vi.fn();
const encryptAuthSecrets = vi.fn();
const decryptAuthSecrets = vi.fn();
const deleteRequestSecrets = vi.fn();

vi.mock('./database.js', () => ({
  getDb: vi.fn(() => ({
    prepare: vi.fn((sql: string) => {
      if (sql.startsWith('DELETE FROM saved_requests')) {
        return { run: runDelete };
      }
      if (sql.includes('FROM saved_requests WHERE id = ?')) {
        return { get: getSelect };
      }
      if (sql.includes('INSERT INTO saved_requests')) {
        return { run: runInsert };
      }
      return { run: vi.fn(), get: vi.fn(), all: vi.fn() };
    }),
  })),
}));

vi.mock('../secrets/secretsService.js', () => ({
  encryptAuthSecrets: (...args: unknown[]) => encryptAuthSecrets(...args),
  decryptAuthSecrets: (...args: unknown[]) => decryptAuthSecrets(...args),
  deleteRequestSecrets: (...args: unknown[]) => deleteRequestSecrets(...args),
}));

vi.mock('../health/runtimeHealth.js', () => ({
  withHistoryRecovery: <T>(operation: () => T) => operation(),
}));

describe('requestRepository secret lifecycle', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getSelect.mockReturnValue({
      id: 'old-id',
      name: 'Example',
      collection_id: null,
      request_json: JSON.stringify({ auth: { type: 'bearer', token: '__ref__:old-id:bearer_token' } }),
      created_at: 1,
      updated_at: 1,
    });
    decryptAuthSecrets.mockImplementation((auth: unknown) => auth);
    encryptAuthSecrets.mockImplementation((newId: string) => ({ type: 'bearer', token: `__ref__:${newId}:bearer_token` }));
  });

  it('re-encrypts auth secrets on duplicate', async () => {
    const repo = await import('./requestRepository.js');
    const duplicated = repo.duplicateSavedRequest('old-id');

    expect(encryptAuthSecrets).toHaveBeenCalledTimes(1);
    expect(duplicated.id).not.toBe('old-id');

    const insertedJson = runInsert.mock.calls[0]?.[3] as string;
    expect(insertedJson).toContain('__ref__:');
    expect(insertedJson).not.toContain('__ref__:old-id:bearer_token');
  });

  it('deletes related secrets when deleting a request', async () => {
    const repo = await import('./requestRepository.js');
    repo.deleteSavedRequest('to-delete');

    expect(runDelete).toHaveBeenCalledWith('to-delete');
    expect(deleteRequestSecrets).toHaveBeenCalledWith('to-delete');
  });
});
