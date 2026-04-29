import process from 'node:process';

export type SupportStatus = 'supported' | 'partial' | 'unsupported';

export interface NetworkSupportCheck {
  feature: 'proxy' | 'pac' | 'ntlm-kerberos' | 'mtls' | 'custom-ca';
  status: SupportStatus;
  notes: string;
}

const hasProxyEnv = (): boolean => {
  const vars = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy'];
  return vars.some((name) => typeof process.env[name] === 'string' && process.env[name]!.trim().length > 0);
};

const hasCustomCa = (): boolean =>
  typeof process.env.NODE_EXTRA_CA_CERTS === 'string' && process.env.NODE_EXTRA_CA_CERTS.trim().length > 0;

export const getEnterpriseNetworkSupportMatrix = (): NetworkSupportCheck[] => [
  {
    feature: 'proxy',
    status: hasProxyEnv() ? 'supported' : 'partial',
    notes: hasProxyEnv()
      ? 'Proxy environment variables detected and available to runtime network stack.'
      : 'No proxy environment variables found. Explicit UI proxy profile support is not configured.',
  },
  {
    feature: 'pac',
    status: 'unsupported',
    notes: 'PAC auto-discovery/evaluation is not implemented yet.',
  },
  {
    feature: 'ntlm-kerberos',
    status: 'unsupported',
    notes: 'Integrated enterprise proxy authentication (NTLM/Kerberos) is not implemented yet.',
  },
  {
    feature: 'mtls',
    status: 'partial',
    notes: 'mTLS client certificate selection is not yet exposed via request settings.',
  },
  {
    feature: 'custom-ca',
    status: hasCustomCa() ? 'supported' : 'partial',
    notes: hasCustomCa()
      ? 'Custom CA bundle is configured via NODE_EXTRA_CA_CERTS.'
      : 'Custom CA bundle is not configured; set NODE_EXTRA_CA_CERTS for enterprise roots.',
  },
];
