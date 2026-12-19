import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { XinzhiXiezuoError } from "./errors.js";
export const DEFAULT_CLIENT_ID = "xinzhi-cli";
export const DEFAULT_SCOPES = "collaboration:read:v2 collaboration:write:v2 offline_access";
export const DEFAULT_REDIRECT_URI = "http://127.0.0.1:53682/callback";
export const AGENT_BADGE_ID_ENV = "XINZHI_AGENT_BADGE_ID";
export const AGENT_DISPLAY_NAME_ENV = "XINZHI_AGENT_DISPLAY_NAME";
/**
 * Environment variables describe the Agent for one CLI process and win over the
 * local login default as a whole group (one Agent per process can still differ
 * from the stored default). Empty values are treated as absent.
 */
export function configuredAgent(config, environment = process.env) {
    const envBadgeId = environment[AGENT_BADGE_ID_ENV]?.trim();
    const envDisplayName = environment[AGENT_DISPLAY_NAME_ENV]?.trim();
    if (envBadgeId || envDisplayName) {
        return { ...(envBadgeId ? { badgeId: envBadgeId } : {}), ...(envDisplayName ? { displayName: envDisplayName } : {}) };
    }
    const badgeId = typeof config.agentBadgeId === "string" ? config.agentBadgeId.trim() : "";
    const displayName = typeof config.agentDisplayName === "string" ? config.agentDisplayName.trim() : "";
    return { ...(badgeId ? { badgeId } : {}), ...(displayName ? { displayName } : {}) };
}
export function configDir() {
    return resolve(process.env.XINZHI_CLI_HOME || join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "xinzhi-cli"));
}
export function configPath() {
    return join(configDir(), "config.json");
}
export function credentialsPath() {
    return join(configDir(), "credentials.json");
}
function ensurePrivateDir() {
    mkdirSync(configDir(), { recursive: true, mode: 0o700 });
    try {
        chmodSync(configDir(), 0o700);
    }
    catch { /* best-effort on filesystems without POSIX modes */ }
}
function readJson(file, fallback) {
    try {
        const value = JSON.parse(readFileSync(file, "utf8"));
        return value && typeof value === "object" ? value : fallback;
    }
    catch (error) {
        if (error.code === "ENOENT")
            return fallback;
        throw new XinzhiXiezuoError("CONFIG_INVALID", `无法读取本地配置文件：${file}`, { cause: error });
    }
}
function writePrivateJson(file, value) {
    ensurePrivateDir();
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
    try {
        chmodSync(file, 0o600);
    }
    catch { /* best-effort */ }
}
export function loadConfig() {
    return readJson(configPath(), {});
}
export function saveConfig(config) {
    writePrivateJson(configPath(), config);
}
export function loadCredentialStore() {
    const value = readJson(credentialsPath(), { version: 1, credentials: {} });
    return value.version === 1 && value.credentials && typeof value.credentials === "object"
        ? value : { version: 1, credentials: {} };
}
export function saveCredentialStore(store) {
    writePrivateJson(credentialsPath(), store);
}
export function loadCredential(apiBase) {
    return loadCredentialStore().credentials[normalizeApiBase(apiBase)];
}
export function saveCredential(credential) {
    const store = loadCredentialStore();
    store.credentials[normalizeApiBase(credential.apiBase)] = { ...credential, apiBase: normalizeApiBase(credential.apiBase) };
    saveCredentialStore(store);
}
export function removeCredential(apiBase) {
    const store = loadCredentialStore();
    const key = normalizeApiBase(apiBase);
    const existed = Boolean(store.credentials[key]);
    delete store.credentials[key];
    if (existed)
        saveCredentialStore(store);
    return existed;
}
/** Accept an origin, a collaboration path, or the complete collaboration/v1 API base. */
export function normalizeApiBase(value) {
    const raw = value.trim();
    if (!raw)
        throw new XinzhiXiezuoError("API_BASE_REQUIRED", "缺少 API 基址；请传入 --api-base 或设置 XINZHI_API_BASE。");
    let url;
    try {
        url = new URL(raw);
    }
    catch {
        throw new XinzhiXiezuoError("API_BASE_INVALID", `API 基址不是有效 URL：${raw}`);
    }
    let pathname = url.pathname.replace(/\/+$/u, "");
    if (!pathname)
        pathname = "/api/collaboration/v1";
    else if (pathname.endsWith("/collaboration"))
        pathname += "/v1";
    url.pathname = pathname;
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/u, "");
}
/** Standard collaboration resource: .../api/collaboration (without /v1 or /mcp). */
export function defaultResourceFor(apiBase) {
    const url = new URL(normalizeApiBase(apiBase));
    url.pathname = url.pathname.replace(/\/v1$/u, "") || "/";
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/u, "");
}
