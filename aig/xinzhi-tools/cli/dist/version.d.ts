/** Product identifiers for the two independently versioned local tools. */
export type XinzhiProduct = "cli" | "skill";
export interface SemverParts {
    major: number;
    minor: number;
    patch: number;
    prerelease: string[];
}
export declare function parseSemver(value: string): SemverParts | null;
/** Semantic-version precedence; returns null when either side is not a SemVer. */
export declare function compareSemver(left: string, right: string): number | null;
/** True only when both values are valid SemVer and `current` is below `minimum`. */
export declare function isVersionBelow(current: string | null | undefined, minimum: string | null | undefined): boolean;
/** True when both values are valid SemVer and `current` is strictly older than `latest`. */
export declare function isVersionOlderThan(current: string | null | undefined, latest: string | null | undefined): boolean;
/** CLI package SemVer. Read from the package manifest that ships with the build. */
export declare function cliVersion(): string;
/** Parse `version` from a SKILL.md frontmatter block. */
export declare function skillVersionFromText(text: string): string | undefined;
/** Bundled Skill SemVer (the SKILL.md copied with the CLI package). */
export declare function bundledSkillVersion(): string;
export declare function readSkillFile(path: string): {
    text: string;
    version: string | undefined;
} | undefined;
