import type { ReleaseFileRecord } from "./version-check.js";
export type UpgradeFetchLike = typeof fetch;
export declare class UpgradeError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export interface DownloadedFile {
    path: string;
    directory: string;
    name: string;
    bytes: number;
    sha256: string;
    sha512: string;
    cleanup(): void;
}
/** Verify a downloaded artifact against the manifest's SHA-256 (preferred) or npm integrity. */
export declare function verifyDownloadedBytes(file: Pick<ReleaseFileRecord, "name" | "sha256" | "size" | "integrity">, bytes: Buffer): {
    sha256: string;
    sha512: string;
};
/**
 * Download a release file into a private temp directory and verify it.
 * Nothing is written to the final destination; the caller decides whether to apply.
 */
export declare function downloadVerifiedFile(file: ReleaseFileRecord, options?: {
    fetch?: UpgradeFetchLike;
    timeoutMs?: number;
}): Promise<DownloadedFile>;
/** Replace one file atomically inside its own directory (write temp, then rename). */
export declare function replaceFileAtomically(targetPath: string, downloaded: DownloadedFile): {
    path: string;
    bytes: number;
    sha256: string;
};
