import { cliVersion, bundledSkillVersion, type XinzhiProduct } from "./version.js";
type FetchLike = typeof fetch;
export type ExplicitVersionSource = "platform" | "github-release" | "npm";
export type InstallSource = ExplicitVersionSource | "git" | "unknown";
export declare const RELEASE_MANIFEST_SCHEMA = "xinzhi-release-manifest-v1";
export declare const VERSION_CACHE_SCHEMA = "xinzhi-version-cache-v1";
export declare const VERSION_CHECK_SCHEMA = "xinzhi-version-check-v1";
export declare const ARTIFACT_FINGERPRINT_SCHEMA = "xinzhi-artifact-fingerprint-v1";
export declare const VERSION_CACHE_TTL_MS: number;
export declare const OFFICIAL_NPM_REGISTRY = "https://registry.npmjs.org";
export declare const CLI_NPM_PACKAGE = "@weixintech/xinzhi-cli";
export declare const SKILL_NPM_PACKAGE = "@weixintech/xinzhi-skill";
export declare const GITHUB_REPOSITORY_ENV = "XINZHI_GITHUB_REPOSITORY";
export declare const RELEASE_MANIFEST_ASSET_NAMES: readonly ["xinzhi-release-manifest.json", "release-manifest.json"];
export interface ReleaseFileRecord {
    name: string;
    url: string;
    sha256: string | null;
    size: number | null;
    /** npm's `dist.integrity` (usually sha512-...), kept so npm packages stay verifiable. */
    integrity?: string | null;
}
export interface ReleaseRecord {
    product: XinzhiProduct;
    latest: string;
    minimumCompatible: string | null;
    files: ReleaseFileRecord[];
    npmPackage?: string;
}
export interface ReleaseManifest {
    schemaVersion: typeof RELEASE_MANIFEST_SCHEMA;
    source: ExplicitVersionSource;
    releases: Record<XinzhiProduct, ReleaseRecord>;
}
export interface VersionCacheEntry {
    source: ExplicitVersionSource;
    package: "xinzhi-cli" | "xinzhi-skill";
    checkedAt: string;
    latest: string;
    minimumCompatible: string | null;
    files: ReleaseFileRecord[];
    apiBase?: string;
    npmPackage?: string;
}
export interface VersionCacheFile {
    schemaVersion: typeof VERSION_CACHE_SCHEMA;
    entries: Record<string, VersionCacheEntry>;
}
/** A fingerprint of the artifact that was installed (or first observed) for a version. */
export interface ArtifactFingerprint {
    version: string;
    sha256: string;
    source: ExplicitVersionSource;
    fileName?: string;
    recordedAt: string;
}
export interface ArtifactFingerprintFile {
    schemaVersion: typeof ARTIFACT_FINGERPRINT_SCHEMA;
    products: Partial<Record<XinzhiProduct, ArtifactFingerprint>>;
}
export interface ProductVersionStatus {
    product: XinzhiProduct;
    current: string;
    latest: string | null;
    minimumCompatible: string | null;
    state: "current" | "update-available" | "upgrade-required" | "unknown";
    updateAvailable: boolean;
    incompatible: boolean;
    /** Same version, different artifact sha256 than the recorded install fingerprint. */
    artifactChanged: boolean;
    installedArtifact: ArtifactFingerprint | null;
    latestSha256: string | null;
    files: ReleaseFileRecord[];
    checkedAt: string | null;
    stale: boolean;
}
export interface VersionFailure {
    source: ExplicitVersionSource;
    code: string;
    message: string;
}
export interface VersionCheckReport {
    schemaVersion: typeof VERSION_CHECK_SCHEMA;
    generatedAt: string;
    source: ExplicitVersionSource;
    requestedSources: ExplicitVersionSource[];
    authoritative: boolean;
    ok: boolean;
    usedCache: boolean;
    stale: boolean;
    checkedAt: string | null;
    networkAttempted: boolean;
    failures: VersionFailure[];
    products: Record<XinzhiProduct, ProductVersionStatus>;
    installSource: InstallSource;
    update: {
        cli: string;
        skill: string;
    };
    warnings: string[];
}
export interface VersionCheckOptions {
    source?: ExplicitVersionSource;
    /** Explicit fallback order; never inferred or enabled implicitly. */
    fallbackSources?: ExplicitVersionSource[];
    apiBase?: string;
    accessToken?: string;
    cliCurrent?: string;
    skillCurrent?: string;
    fetch?: FetchLike;
    now?: number;
    timeoutMs?: number;
    /** Manual check / update: ignore the 24h cache and fetch again. */
    force?: boolean;
    /** Offline mode: only look at the local cache; never touch the network. */
    cacheOnly?: boolean;
    githubRepository?: string;
}
export declare class VersionSourceError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export declare function versionCachePath(): string;
export declare function artifactFingerprintPath(): string;
/** Never throws: a corrupt fingerprint file must not block ordinary commands. */
export declare function loadArtifactFingerprints(): ArtifactFingerprintFile;
export declare function recordArtifactFingerprint(product: XinzhiProduct, input: Omit<ArtifactFingerprint, "recordedAt"> & {
    recordedAt?: string;
}): void;
/** The release file that represents a product's installable artifact. */
export declare function releaseArtifactFile(product: XinzhiProduct, files: ReleaseFileRecord[]): ReleaseFileRecord | undefined;
/** Never throws: a corrupt or unreadable cache must not block ordinary commands. */
export declare function loadVersionCache(): VersionCacheFile;
export declare function readCachedRelease(source: ExplicitVersionSource, product: XinzhiProduct, apiBase: string, now?: number): {
    release: ReleaseRecord;
    checkedAt: string;
    ageMs: number;
    stale: boolean;
} | undefined;
export declare function storeManifestInCache(manifest: ReleaseManifest, checkedAt: string, apiBase?: string): void;
export declare function fetchPlatformManifest(options: {
    apiBase: string;
    accessToken?: string;
    fetch?: FetchLike;
    timeoutMs?: number;
}): Promise<ReleaseManifest>;
/** npm source always reads the official registry; downstream mirrors are never treated as authoritative. */
export declare function fetchNpmManifest(options?: {
    fetch?: FetchLike;
    timeoutMs?: number;
}): Promise<ReleaseManifest>;
/** GitHub Releases source. The repository must be configured explicitly; no repository is guessed. */
export declare function fetchGithubReleaseManifest(options?: {
    repository?: string;
    fetch?: FetchLike;
    timeoutMs?: number;
}): Promise<ReleaseManifest>;
export declare function detectInstallSource(): InstallSource;
/** A local git checkout (development tree) is developer-managed; updaters must never overwrite it. */
export declare function isGitCheckoutInstall(): boolean;
export declare function checkVersions(options?: VersionCheckOptions): Promise<VersionCheckReport>;
/** Local-only hint from the 24h cache (no network). Used before an ordinary command runs. */
export declare function cachedVersionWarnings(options?: {
    apiBase?: string;
    cliCurrent?: string;
    skillCurrent?: string;
    now?: number;
}): string[];
export { cliVersion, bundledSkillVersion };
