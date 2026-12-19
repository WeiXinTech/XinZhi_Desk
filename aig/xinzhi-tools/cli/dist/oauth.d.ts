import type { StoredCredential } from "./config.js";
export interface ResourceMetadata {
    resource: string;
    authorization_servers?: string[];
    scopes_supported?: string[];
    [key: string]: unknown;
}
export interface AuthorizationServerMetadata {
    issuer: string;
    authorization_endpoint: string;
    token_endpoint: string;
    registration_endpoint?: string;
    revocation_endpoint?: string;
    jwks_uri?: string;
    [key: string]: unknown;
}
export interface TokenResponse {
    access_token: string;
    token_type?: string;
    expires_in?: number;
    refresh_token?: string;
    scope?: string;
    [key: string]: unknown;
}
export interface OAuthDiscovery {
    apiBase: string;
    resource: string;
    resourceMetadataUrl: string;
    issuer: string;
    metadata: AuthorizationServerMetadata;
}
export declare function discoverOAuth(apiBaseInput: string, options?: {
    resource?: string;
    fetch?: typeof fetch;
}): Promise<OAuthDiscovery>;
export declare function createPkce(): {
    verifier: string;
    challenge: string;
};
export declare function authorizationUrl(discovery: OAuthDiscovery, input: {
    clientId: string;
    redirectUri: string;
    scope: string;
    state: string;
    codeChallenge: string;
}): string;
export declare function exchangeAuthorizationCode(discovery: OAuthDiscovery, input: {
    clientId: string;
    redirectUri: string;
    code: string;
    codeVerifier: string;
    scope: string;
    fetch?: typeof fetch;
}): Promise<StoredCredential>;
export declare function refreshCredential(credential: StoredCredential, fetchImpl?: typeof fetch): Promise<StoredCredential>;
export declare function loginWithBrowser(input: {
    apiBase: string;
    clientId: string;
    redirectUri: string;
    scope: string;
    resource?: string;
    fetch?: typeof fetch;
    noBrowser?: boolean;
    timeoutMs?: number;
    announce?: (url: string) => void;
}): Promise<StoredCredential>;
