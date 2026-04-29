import { beforeEach, describe, expect, it } from 'vitest';
import { getEnterpriseNetworkSupportMatrix } from './networkSupport.js';

describe('getEnterpriseNetworkSupportMatrix', () => {
  beforeEach(() => {
    delete process.env.HTTP_PROXY;
    delete process.env.HTTPS_PROXY;
    delete process.env.NODE_EXTRA_CA_CERTS;
  });

  it('marks proxy as partial when no env variables are present', () => {
    const matrix = getEnterpriseNetworkSupportMatrix();
    const proxy = matrix.find((item) => item.feature === 'proxy');
    expect(proxy?.status).toBe('partial');
  });

  it('marks proxy and custom-ca as supported when configured', () => {
    process.env.HTTPS_PROXY = 'http://proxy.internal:8080';
    process.env.NODE_EXTRA_CA_CERTS = '/etc/ssl/certs/company.pem';

    const matrix = getEnterpriseNetworkSupportMatrix();
    const proxy = matrix.find((item) => item.feature === 'proxy');
    const customCa = matrix.find((item) => item.feature === 'custom-ca');

    expect(proxy?.status).toBe('supported');
    expect(customCa?.status).toBe('supported');
  });
});
