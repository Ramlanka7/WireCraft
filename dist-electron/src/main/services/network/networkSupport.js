import process from 'node:process';
const hasProxyEnv = () => {
    const vars = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy'];
    return vars.some((name) => typeof process.env[name] === 'string' && process.env[name].trim().length > 0);
};
const hasCustomCa = () => typeof process.env.NODE_EXTRA_CA_CERTS === 'string' && process.env.NODE_EXTRA_CA_CERTS.trim().length > 0;
export const getEnterpriseNetworkSupportMatrix = () => [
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
