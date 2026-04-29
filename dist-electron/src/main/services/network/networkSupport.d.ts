export type SupportStatus = 'supported' | 'partial' | 'unsupported';
export interface NetworkSupportCheck {
    feature: 'proxy' | 'pac' | 'ntlm-kerberos' | 'mtls' | 'custom-ca';
    status: SupportStatus;
    notes: string;
}
export declare const getEnterpriseNetworkSupportMatrix: () => NetworkSupportCheck[];
