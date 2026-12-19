export declare const DEFAULT_CLIENT_ID = "xinzhi-cli";
export declare const DEFAULT_SCOPES = "collaboration:read:v2 collaboration:write:v2 offline_access";
export declare const DEFAULT_REDIRECT_URI = "http://127.0.0.1:53682/callback";
export declare const AGENT_BADGE_ID_ENV = "XINZHI_AGENT_BADGE_ID";
export declare const AGENT_DISPLAY_NAME_ENV = "XINZHI_AGENT_DISPLAY_NAME";
export interface CliConfig {
    apiBase?: string;
    organizationId?: string;
    clientId?: string;
    resource?: string;
    scopes?: string;
    redirectUri?: string;
    /** Default Agent badge id for this machine (login --agent-badge-id). */
    agentBadgeId?: string;
    /** Default Agent display name for agents not registered in the badge catalog. */
    agentDisplayName?: string;
    schemaDigests?: Record<string, string>;
    [key: string]: unknown;
}
export interface ResolvedCliAgent {
    badgeId?: string;
    displayName?: string;
}
/**
 * Environment variables describe the Agent for one CLI process and win over the
 * local login default as a whole group (one Agent per process can still differ
 * from the stored default). Empty values are treated as absent.
 */
export declare function configuredAgent(config: CliConfig, environment?: NodeJS.ProcessEnv): ResolvedCliAgent;
export interface StoredCredential {
    apiBase: string;
    accessToken: string;
    tokenType?: string;
    refreshToken?: string;
    expiresAt?: number;
    tokenEndpoint?: string;
    authorizationEndpoint?: string;
    issuer?: string;
    clientId: string;
    resource: string;
    scope?: string;
}
export interface CredentialStore {
    version: 1;
    credentials: Record<string, StoredCredential>;
}
export declare function configDir(): string;
export declare function configPath(): string;
export declare function credentialsPath(): string;
export declare function loadConfig(): CliConfig;
export declare function saveConfig(config: CliConfig): void;
export declare function loadCredentialStore(): CredentialStore;
export declare function saveCredentialStore(store: CredentialStore): void;
export declare function loadCredential(apiBase: string): StoredCredential | undefined;
export declare function saveCredential(credential: StoredCredential): void;
export declare function removeCredential(apiBase: string): boolean;
/** Accept an origin, a collaboration path, or the complete collaboration/v1 API base. */
export declare function normalizeApiBase(value: string): string;
/** Standard collaboration resource: .../api/collaboration (without /v1 or /mcp). */
export declare function defaultResourceFor(apiBase: string): string;
