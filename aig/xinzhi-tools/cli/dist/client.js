import { createHash, randomUUID } from "node:crypto";
import { XinzhiXiezuoError } from "./errors.js";
import { GENERATED_SCHEMA_DIGEST } from "./generated-schema.js";
import { presentStatus, resolveAvailableStatus } from "./status.js";
import { cliVersion } from "./version.js";
const categories = ["input", "process", "output"];
const defaultCategoryLabels = { input: "任务主体", process: "任务执行方案", output: "交付物" };
const defaultRangeBytes = 262_144;
export function newOperationIdentity() {
    const operationId = `xinzhi-${randomUUID()}`;
    return { operationId, idempotencyKey: operationId };
}
function requireText(text) {
    if (typeof text !== "string" || text.length === 0) {
        throw new XinzhiXiezuoError("PROGRESS_TEXT_REQUIRED", "缺少进展文本：请传入 --text 或 --text-file（- 表示 stdin）。");
    }
    return text;
}
export class XiezuoClient {
    apiBase;
    organizationId;
    warnings = [];
    agentBadgeId;
    agentDisplayName;
    invocationChannel;
    schemaDrift;
    accessToken;
    fetchImpl;
    options;
    schemaPromise;
    lastCapabilities;
    /** Present after verifySchema() succeeds. */
    get verifiedSchemaDigest() {
        return this.lastCapabilities?.schemaDigest;
    }
    constructor(options) {
        this.options = options;
        this.apiBase = options.apiBase.replace(/\/+$/u, "");
        this.organizationId = options.organizationId;
        this.accessToken = options.accessToken;
        this.fetchImpl = options.fetch ?? fetch;
        const declared = typeof options.agent === "string" ? { badgeId: options.agent } : options.agent ?? {};
        const badgeId = (declared.badgeId ?? declared.agentBadgeId ?? options.agentBadgeId)?.trim();
        const displayName = (declared.displayName ?? declared.agentDisplayName ?? options.agentDisplayName)?.trim();
        this.agentBadgeId = badgeId || undefined;
        this.agentDisplayName = displayName || undefined;
        this.invocationChannel = options.invocationChannel ?? "sdk";
    }
    warning(message) {
        this.warnings.push(message);
        this.options.onWarning?.(message);
    }
    org() {
        if (!this.organizationId) {
            throw new XinzhiXiezuoError("ORGANIZATION_REQUIRED", "缺少企业（organizationId）：请在 xinzhi-cli login 时选择，或传入 --org / 设置 XINZHI_ORG_ID。");
        }
        return this.organizationId;
    }
    async rawRequest(path, init = {}) {
        const url = new URL(`${this.apiBase}${path}`);
        for (const [key, value] of Object.entries(init.query ?? {})) {
            if (value !== undefined && value !== null)
                url.searchParams.set(key, String(value));
        }
        const headers = {
            accept: "application/json",
            "x-xinzhi-cli-version": this.options.cliVersion ?? cliVersion(),
            ...(this.options.skillVersion ? { "x-xinzhi-skill-version": this.options.skillVersion } : {}),
        };
        if (this.agentBadgeId)
            headers["x-wxt-agent-badge-id"] = this.agentBadgeId;
        if (this.agentDisplayName)
            headers["x-wxt-agent-display-name"] = this.agentDisplayName;
        headers["x-wxt-invocation-channel"] = this.invocationChannel === "api" ? "http_api" : this.invocationChannel;
        if (init.auth !== false)
            headers.authorization = `Bearer ${this.accessToken}`;
        if (init.withOrg !== false && this.organizationId)
            headers["x-wxt-organization-id"] = this.organizationId;
        if (init.body !== undefined)
            headers["content-type"] = "application/json";
        let response;
        try {
            response = await this.fetchImpl(url, { method: init.method ?? "GET", headers,
                ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) });
        }
        catch (error) {
            throw new XinzhiXiezuoError("NETWORK_UNKNOWN", `网络请求未返回确定结果：${error instanceof Error ? error.message : String(error)}。若这是写入，请按原 operationId 查询。`, { cause: error });
        }
        if (response.status === 401 && init.auth !== false && init.retryAuth !== false && this.options.onUnauthorized) {
            const next = await this.options.onUnauthorized();
            if (next) {
                this.accessToken = next;
                return this.rawRequest(path, { ...init, retryAuth: false });
            }
        }
        return response;
    }
    async responseJson(response, path) {
        const text = await response.text();
        let body;
        try {
            body = text ? JSON.parse(text) : null;
        }
        catch {
            body = null;
        }
        if (!response.ok)
            this.throwResponseError(response, body);
        if (body === null)
            throw new XinzhiXiezuoError("INVALID_RESPONSE", `服务端响应不是 JSON（${path}）。`, { status: response.status });
        return body;
    }
    throwResponseError(response, body) {
        const error = (body && typeof body === "object" && "error" in body ? body.error : undefined);
        const code = error?.code ?? `HTTP_${response.status}`;
        const detail = error?.details !== undefined ? ` ${JSON.stringify(error.details)}` : "";
        const requestId = response.headers.get("x-request-id") ?? undefined;
        throw new XinzhiXiezuoError(code, `${code}（HTTP ${response.status}）${detail}${requestId ? ` requestId=${requestId}` : ""}`, { status: response.status, details: error?.details, requestId, body: body ?? undefined });
    }
    async request(path, init = {}) {
        const response = await this.rawRequest(path, init);
        return this.responseJson(response, path);
    }
    /** Fetch the generated schema catalog and check its exact UTF-8 SHA-256 against capabilities.schemaDigest. */
    async verifySchema() {
        if (!this.schemaPromise)
            this.schemaPromise = this.performSchemaCheck();
        return this.schemaPromise;
    }
    async performSchemaCheck() {
        const capabilities = await this.capabilities();
        const response = await this.rawRequest(capabilities.schemaUrl?.startsWith("/") ? capabilities.schemaUrl : "/schema");
        if (!response.ok) {
            const text = await response.text();
            let body = null;
            try {
                body = text ? JSON.parse(text) : null;
            }
            catch { /* noop */ }
            this.throwResponseError(response, body);
        }
        const schemaText = await response.text();
        const digest = createHash("sha256").update(schemaText, "utf8").digest("hex");
        if (digest !== capabilities.schemaDigest) {
            throw new XinzhiXiezuoError("SCHEMA_DIGEST_MISMATCH", `GET /schema 的 SHA-256（${digest}）与 capabilities.schemaDigest（${capabilities.schemaDigest}）不一致，已停止按旧 schema 写入。`);
        }
        const previous = this.options.lastSeenSchemaDigest;
        const accepted = previous === capabilities.schemaDigest;
        if (capabilities.schemaDigest !== GENERATED_SCHEMA_DIGEST && !accepted) {
            const message = previous && previous !== capabilities.schemaDigest
                ? `服务端 schemaDigest 已变化（${previous.slice(0, 12)}… → ${capabilities.schemaDigest.slice(0, 12)}…），当前 SDK 生成时依据的是 ${GENERATED_SCHEMA_DIGEST.slice(0, 12)}…。SDK 落后于平台，请升级；旧结构高层写入已停止。核对后也可运行 xinzhi-cli xiezuo schema --accept。`
                : `当前 SDK 生成时依据的 schemaDigest 与平台不一致（SDK ${GENERATED_SCHEMA_DIGEST.slice(0, 12)}…，平台 ${capabilities.schemaDigest.slice(0, 12)}…）。SDK 落后于平台，请升级；旧结构高层写入已停止。核对后也可运行 xinzhi-cli xiezuo schema --accept。`;
            this.schemaDrift = { previous: previous ?? GENERATED_SCHEMA_DIGEST, current: capabilities.schemaDigest, message };
            this.warning(message);
        }
        this.lastCapabilities = capabilities;
        return capabilities;
    }
    async ensureWritableSchema() {
        if (this.options.checkSchemaOnWrite === false)
            return;
        await this.verifySchema();
        if (this.schemaDrift && !this.options.acceptSchemaDrift) {
            throw new XinzhiXiezuoError("SCHEMA_DRIFT_UPGRADE_REQUIRED", this.schemaDrift.message);
        }
    }
    async capabilities() {
        return this.request("/capabilities", { withOrg: false });
    }
    async organizations() {
        return this.request("/organizations", { withOrg: false });
    }
    async guide() {
        const capabilities = await this.verifySchema();
        return capabilities.writebackGuide;
    }
    async getObject(objectId) {
        this.org();
        return this.request(`/objects/${encodeURIComponent(objectId)}`);
    }
    async getWorkflow(objectId, query = {}) {
        this.org();
        return this.request(`/objects/${encodeURIComponent(objectId)}/workflow`, {
            query: { revision: query.revision, cursor: query.cursor, limit: query.limit ?? 200 },
        });
    }
    async getWorkflowProgress(objectId, revision) {
        this.org();
        return this.request(`/objects/${encodeURIComponent(objectId)}/workflow-progress`, { query: { revision } });
    }
    async getSource(objectId, options) {
        this.org();
        return this.request(`/objects/${encodeURIComponent(objectId)}/source`, {
            query: { revision: options.revision, category: options.category,
                start: options.start === undefined ? undefined : Math.max(0, Math.floor(options.start)),
                length: options.length === undefined ? undefined : Math.max(1, Math.floor(options.length)) },
        });
    }
    async command(envelope) {
        this.org();
        return this.request("/commands", { method: "POST", body: envelope });
    }
    async sendOperationCommand(envelope, operationId) {
        try {
            return await this.command(envelope);
        }
        catch (error) {
            if (error instanceof XinzhiXiezuoError) {
                if (error.code === "NETWORK_UNKNOWN") {
                    throw new XinzhiXiezuoError("RESULT_UNKNOWN", `写入请求结果未知，请勿自动换键重试；请用原 operationId 查询：xinzhi-cli xiezuo operation ${operationId}`, { cause: error, operationId });
                }
                if (!error.operationId) {
                    throw new XinzhiXiezuoError(error.code, `${error.message}（原操作 operationId=${operationId}，可按此查询原操作）`, { status: error.status, details: error.details, requestId: error.requestId, operationId, cause: error });
                }
            }
            throw error;
        }
    }
    async operation(operationId) {
        this.org();
        return this.request(`/operations/${encodeURIComponent(operationId)}`);
    }
    /** Read all step index-level facts with exactly three batched reads for ordinary tasks:
     * workflow structure, workflow-progress, and the root object. Never downloads body text. */
    async show(taskId) {
        this.org();
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                let workflow = await this.getWorkflow(taskId, { limit: 200 });
                const first = workflow;
                const steps = [...workflow.steps];
                const links = [...workflow.links];
                while (workflow.nextCursor && workflow.hasMoreVisible) {
                    if (steps.length > 10_000)
                        throw new XinzhiXiezuoError("SHOW_TOO_LARGE", "任务步骤超过全景显示上限 10,000。");
                    const next = await this.getWorkflow(taskId, { revision: first.revision, cursor: workflow.nextCursor, limit: 200 });
                    steps.push(...next.steps);
                    links.push(...next.links.filter(link => !links.some(existing => existing.id === link.id)));
                    workflow = next;
                }
                let state;
                try {
                    state = await this.getWorkflowProgress(taskId, first.revision);
                }
                catch (error) {
                    if (error instanceof XinzhiXiezuoError && error.code === "BASELINE_RESET_REQUIRED")
                        continue;
                    throw error;
                }
                if (state.headRevision && state.headRevision !== first.revision)
                    continue;
                const root = await this.getObject(taskId);
                const byObject = new Map(state.steps.map(step => [step.objectId, step]));
                const dependencies = links.filter(link => link.kind === "DEPENDENCY")
                    .map(link => ({ fromPlacementId: link.fromPlacementId, toPlacementId: link.toPlacementId, label: link.label }));
                const dependsOn = new Map();
                for (const dependency of dependencies) {
                    const current = dependsOn.get(dependency.toPlacementId) ?? [];
                    if (!current.includes(dependency.fromPlacementId))
                        current.push(dependency.fromPlacementId);
                    dependsOn.set(dependency.toPlacementId, current);
                }
                const stepViews = steps.map(step => {
                    const current = byObject.get(step.pin.objectId);
                    const hintOverride = first.fieldHints?.stepOverrides?.[step.placementId];
                    if (!current) {
                        return { placementId: step.placementId, parentPlacementId: step.parentPlacementId, objectId: step.pin.objectId,
                            name: step.content.currentName ?? step.content.name, pin: step.pin, currentContentRevision: null, controlRevision: null,
                            status: null,
                            statusRaw: null, statusCode: null, semantic: null, statusLabel: null, availableStatuses: [],
                            categories: step.content.categories ?? null, legacyBodyBytes: step.content.legacyBodyBytes,
                            progressUpdatedAt: null, progress: null, archived: null, deleted: null, pinBehind: null, missingState: true,
                            dependsOn: dependsOn.get(step.placementId) ?? [], actions: step.actions,
                            ...(hintOverride ? { fieldHintsOverride: hintOverride } : {}) };
                    }
                    return { placementId: step.placementId, parentPlacementId: step.parentPlacementId, objectId: step.pin.objectId,
                        name: current.name, pin: step.pin, currentContentRevision: current.contentRevision, controlRevision: current.controlRevision,
                        status: current.status,
                        statusRaw: current.statusRaw, statusCode: current.statusCode, semantic: current.semantic, statusLabel: current.statusLabel,
                        availableStatuses: current.availableStatuses, categories: current.categories ?? step.content.categories ?? null,
                        legacyBodyBytes: current.legacyBodyBytes, progressUpdatedAt: current.progressUpdatedAt, progress: current.progress,
                        archived: current.archived, deleted: current.deleted, pinBehind: step.pin.contentRevision !== current.contentRevision,
                        missingState: false, dependsOn: dependsOn.get(step.placementId) ?? [], actions: step.actions,
                        ...(hintOverride ? { fieldHintsOverride: hintOverride } : {}) };
                });
                const rootPresentation = presentStatus(root.status, root.defaults);
                const warnings = [];
                if (stepViews.some(step => step.missingState))
                    warnings.push("部分步骤状态当前不可读或未进入进度读取范围；未看到不等于不存在。");
                if (stepViews.some(step => step.pinBehind === true))
                    warnings.push("存在流程 pin 落后于当前正文的步骤；请按平台 guide 决定是否更新 pin。");
                const result = {
                    schemaVersion: "xinzhi-xiezuo-show-v1",
                    taskId,
                    name: root.name,
                    guideVersion: first.guideVersion,
                    capturedAt: first.capture.capturedAt,
                    stateCapturedAt: state.capturedAt,
                    workflow: { revision: first.revision, version: first.version, role: first.role, independentTask: first.independentTask,
                        rootContentRevision: first.root.contentRevision },
                    root: { objectId: root.id, name: root.name, contentRevision: root.contentRevision, controlRevision: root.controlRevision,
                        status: root.status, ...rootPresentation, progress: root.progress, progressUpdatedAt: root.progressUpdatedAt,
                        archived: root.archived, deleted: root.deleted, actions: root.actions },
                    ...(first.fieldHints ? { fieldHints: first.fieldHints } : {}),
                    links, dependencies, steps: stepViews, warnings,
                };
                return result;
            }
            catch (error) {
                if (error instanceof XinzhiXiezuoError && error.code === "BASELINE_RESET_REQUIRED")
                    continue;
                throw error;
            }
        }
        throw new XinzhiXiezuoError("WORKFLOW_CHANGED_DURING_READ", "读取期间任务结构连续变化；请稍后重试 show。");
    }
    async stepShow(stepId, options = {}) {
        this.org();
        const object = await this.getObject(stepId);
        const status = presentStatus(object.status, object.defaults);
        const result = {
            schemaVersion: "xinzhi-xiezuo-step-show-v1",
            objectId: object.id, name: object.name, contentRevision: object.contentRevision, controlRevision: object.controlRevision,
            status: status.statusCode, ...status, progress: object.progress, progressUpdatedAt: object.progressUpdatedAt,
            archived: object.archived, deleted: object.deleted, actions: object.actions,
        };
        if (!options.category)
            return result;
        if (!categories.includes(options.category))
            throw new XinzhiXiezuoError("CATEGORY_INVALID", "正文分类必须是 input、process 或 output。");
        const revision = options.revision ?? object.contentRevision;
        const length = options.length;
        let start = options.start ?? 0;
        let body = "";
        let last;
        let missing = false;
        try {
            do {
                const page = await this.getSource(stepId, { revision, category: options.category, start,
                    ...(length !== undefined ? { length } : { length: defaultRangeBytes }) });
                last = page;
                body += page.body;
                if (page.range.nextStart === null)
                    break;
                start = page.range.nextStart;
            } while (length === undefined);
        }
        catch (error) {
            if (error instanceof XinzhiXiezuoError && error.code === "SOURCE_CATEGORY_NOT_PROVIDED")
                missing = true;
            else
                throw error;
        }
        if (!last) {
            result.category = options.category;
            result.label = null;
            result.requestRevision = revision;
            result.body = "";
            result.provided = false;
            result.range = { start: options.start ?? 0, end: options.start ?? 0, totalBytes: 0, nextStart: null, complete: true };
            if (!missing)
                result.provided = false;
            return result;
        }
        result.category = options.category;
        result.label = last.label ?? null;
        result.requestRevision = revision;
        result.body = body;
        result.provided = true;
        result.range = { ...last.range, start: options.start ?? 0, end: last.range.end };
        if (length !== undefined)
            result.range = last.range;
        return result;
    }
    summarizeReadback(object) {
        return { objectId: object.id, name: object.name, contentRevision: object.contentRevision,
            controlRevision: object.controlRevision, status: object.status, progress: object.progress,
            progressUpdatedAt: object.progressUpdatedAt, archived: object.archived, deleted: object.deleted };
    }
    async progressCommand(stepId, text, status) {
        await this.ensureWritableSchema();
        const object = await this.getObject(stepId);
        const selected = status === undefined ? undefined : resolveAvailableStatus(object.defaults, status);
        const input = selected === undefined ? { text } : { status: selected.code, text };
        const identity = newOperationIdentity();
        const result = await this.sendOperationCommand({ schemaVersion: "collaboration-command-v1", ...identity, kind: "progress",
            target: stepId, expected: { control: object.controlRevision }, input }, identity.operationId);
        const readback = await this.getObject(stepId);
        return { operationId: identity.operationId, result, ...(selected ? { selectedStatus: selected } : {}),
            readback: this.summarizeReadback(readback), warnings: [] };
    }
    async semanticProgress(stepId, textInput, semantic) {
        const text = requireText(typeof textInput === "string" ? textInput : textInput?.text);
        await this.ensureWritableSchema();
        const object = await this.getObject(stepId);
        const selected = resolveAvailableStatus(object.defaults, semantic);
        const identity = newOperationIdentity();
        const result = await this.sendOperationCommand({ schemaVersion: "collaboration-command-v1", ...identity, kind: "progress",
            target: stepId, expected: { control: object.controlRevision }, input: { status: selected.code, text } }, identity.operationId);
        const readback = await this.getObject(stepId);
        return { operationId: identity.operationId, result, selectedStatus: selected,
            readback: this.summarizeReadback(readback), warnings: [] };
    }
    async stepStart(stepId, text) {
        return this.semanticProgress(stepId, text, "running");
    }
    async stepComplete(stepId, text) {
        const actualText = requireText(typeof text === "string" ? text : text?.text);
        await this.ensureWritableSchema();
        const object = await this.getObject(stepId);
        const missing = [];
        for (const category of categories) {
            try {
                const probe = await this.getSource(stepId, { revision: object.contentRevision, category, start: 0, length: 4 });
                if (probe.range.totalBytes === 0)
                    missing.push(category);
            }
            catch (error) {
                if (error instanceof XinzhiXiezuoError && error.code === "SOURCE_CATEGORY_NOT_PROVIDED")
                    missing.push(category);
                else
                    throw error;
            }
        }
        const selected = resolveAvailableStatus(object.defaults, "completed");
        const identity = newOperationIdentity();
        const result = await this.sendOperationCommand({ schemaVersion: "collaboration-command-v1", ...identity, kind: "progress",
            target: stepId, expected: { control: object.controlRevision }, input: { status: selected.code, text: actualText } }, identity.operationId);
        const readback = await this.getObject(stepId);
        const warnings = missing.length ? [`正文尚未提供：${missing.join("、")}；已按指令继续完成。`] : [];
        return { operationId: identity.operationId, result, selectedStatus: selected,
            readback: this.summarizeReadback(readback), warnings };
    }
    async stepSkip(stepId, text) {
        return this.semanticProgress(stepId, text, "cancelled");
    }
    async stepProgress(stepId, input) {
        const value = typeof input === "string" ? { text: input } : input ?? { text: "" };
        const text = requireText(value.text);
        return this.progressCommand(stepId, text, value.status);
    }
    async stepStatus(stepId, input) {
        const text = requireText(input?.text);
        if (!input?.status)
            throw new XinzhiXiezuoError("STATUS_REQUIRED", "缺少 --status；可传当前可用状态码或状态语义（如 running/completed/cancelled）。");
        return this.progressCommand(stepId, text, input.status);
    }
    async categoryPayload(stepId, object, provided, input) {
        const payload = {};
        for (const category of provided) {
            let label = defaultCategoryLabels[category];
            try {
                const page = await this.getSource(stepId, { revision: object.contentRevision, category, start: 0, length: 4 });
                if (page.label)
                    label = page.label;
            }
            catch (error) {
                if (!(error instanceof XinzhiXiezuoError && error.code === "SOURCE_CATEGORY_NOT_PROVIDED"))
                    throw error;
            }
            payload[category] = { label, source: input[category] };
        }
        return payload;
    }
    async locateStepPlacement(stepId, object, taskId) {
        let targetTask = taskId?.trim() || undefined;
        if (!targetTask) {
            let ownerId = object.ownerObjectId;
            const seen = new Set();
            while (ownerId && !seen.has(ownerId)) {
                seen.add(ownerId);
                const owner = await this.getObject(ownerId);
                if (owner.ownerObjectId === null) {
                    targetTask = owner.id;
                    break;
                }
                ownerId = owner.ownerObjectId;
            }
        }
        if (!targetTask)
            return null;
        try {
            const workflow = await this.getWorkflow(targetTask, { limit: 200 });
            const placement = workflow.steps.find(step => step.pin.objectId === stepId);
            return placement ? { taskId: targetTask, workflow, placement } : null;
        }
        catch {
            return null;
        }
    }
    async stepContent(stepId, input, options = {}) {
        const provided = categories.filter(category => typeof input[category] === "string");
        if (!provided.length)
            throw new XinzhiXiezuoError("CONTENT_REQUIRED", "至少需要提供 input、process 或 output 中的一类正文。");
        await this.ensureWritableSchema();
        const object = await this.getObject(stepId);
        const categoriesPayload = await this.categoryPayload(stepId, object, provided, input);
        if (options.syncPin) {
            const located = await this.locateStepPlacement(stepId, object, options.taskId);
            if (!located)
                throw new XinzhiXiezuoError("WORKFLOW_PLACEMENT_NOT_FOUND", "找不到该步骤所属的任务流程位置；请传入所属任务 objectId（--task）。");
            const mutation = await this.patchWorkflow(located.taskId, { updateSteps: [{
                        placementId: located.placement.placementId, categories: categoriesPayload, expectedContentRevision: object.contentRevision,
                    }] });
            const readback = await this.getObject(stepId);
            const placement = mutation.workflow.steps.find(step => step.placementId === located.placement.placementId);
            const pinBehind = placement ? placement.pin.contentRevision !== readback.contentRevision : null;
            const warnings = [];
            if (pinBehind && placement)
                warnings.push(`流程 pin 仍指向旧正文版本（${placement.pin.contentRevision}）；当前正文为 ${readback.contentRevision}。`);
            return { operationId: mutation.operationId, result: mutation.result, readback: this.summarizeReadback(readback),
                contentRevision: readback.contentRevision, pinBehind,
                pin: placement ? { taskId: located.taskId, placementId: placement.placementId, contentRevision: placement.pin.contentRevision } : null,
                warnings };
        }
        const identity = newOperationIdentity();
        const result = await this.sendOperationCommand({ schemaVersion: "collaboration-command-v1", ...identity, kind: "workflow",
            target: stepId, expected: { content: object.contentRevision },
            input: { action: "content", categories: categoriesPayload } }, identity.operationId);
        const readback = await this.getObject(stepId);
        let pinBehind = null;
        let pin = null;
        const warnings = [];
        try {
            const located = await this.locateStepPlacement(stepId, object, options.taskId);
            if (located) {
                const { placement, taskId } = located;
                pinBehind = placement.pin.contentRevision !== readback.contentRevision;
                pin = { taskId, placementId: placement.placementId, contentRevision: placement.pin.contentRevision };
                if (pinBehind)
                    warnings.push(`流程 pin 仍指向旧正文版本（${placement.pin.contentRevision}）；当前正文为 ${readback.contentRevision}。请按 guide 决定是否用 workflow 命令更新 pin。`);
            }
        }
        catch { /* pin is advisory; read-back facts below remain authoritative */ }
        return { operationId: identity.operationId, result, readback: this.summarizeReadback(readback),
            contentRevision: readback.contentRevision, pinBehind, pin, warnings };
    }
    /** Reuse workflow/publish-draft with one generated operation identity and read back the new pins. */
    async createWorkflow(draft, note = "") {
        await this.ensureWritableSchema();
        const identity = newOperationIdentity();
        const result = await this.sendOperationCommand({ schemaVersion: "collaboration-command-v1", ...identity, kind: "workflow",
            input: { action: "publish-draft", draft, note } }, identity.operationId);
        if (!result.objectId || !result.workflow?.revision)
            throw new XinzhiXiezuoError("INVALID_RESPONSE", "publish-draft 回执缺少 objectId 或 workflow revision。");
        const workflow = await this.getWorkflow(result.objectId, { revision: result.workflow.revision, limit: 200 });
        return { operationId: identity.operationId, result, workflow };
    }
    /** Build the exact workflow/patch command with freshly read expected revisions (no write). */
    async prepareWorkflowPatch(taskId, patch) {
        if (!taskId?.trim())
            throw new XinzhiXiezuoError("ARGUMENT_ERROR", "workflow patch 需要任务 objectId。");
        await this.ensureWritableSchema();
        const workflow = await this.getWorkflow(taskId, { limit: 200 });
        const root = await this.getObject(taskId);
        const updates = Array.isArray(patch.updateSteps) ? patch.updateSteps : [];
        const needsContent = updates.filter(update => update.name !== undefined || update.summary !== undefined
            || update.body !== undefined || update.categories !== undefined);
        const filledUpdates = updates.map(update => ({ ...update }));
        if (needsContent.some(update => !update.expectedContentRevision)) {
            const states = await this.getWorkflowProgress(taskId, workflow.revision);
            const byObject = new Map(states.steps.map(state => [state.objectId, state]));
            for (const update of filledUpdates) {
                const contentFields = update.name !== undefined || update.summary !== undefined || update.body !== undefined || update.categories !== undefined;
                if (!contentFields || update.expectedContentRevision !== undefined)
                    continue;
                const placement = workflow.steps.find(step => step.placementId === update.placementId);
                const state = placement ? byObject.get(placement.pin.objectId) : undefined;
                if (!state)
                    throw new XinzhiXiezuoError("EXPECTED_CONTENT_REQUIRED", `无法为 ${String(update.placementId)} 读取当前 contentRevision；请在 --file 中提供 expectedContentRevision。`);
                update.expectedContentRevision = state.contentRevision;
            }
        }
        const { taskId: _taskId, target: _target, expectedWorkflowRevision: _expectedWorkflowRevision, expected: _expected, action: _action, ...body } = patch;
        if (filledUpdates.length)
            body.updateSteps = filledUpdates;
        const input = { action: "patch", ...body, expectedWorkflowRevision: workflow.revision };
        return { input, expected: { control: root.controlRevision }, workflow };
    }
    /** Accept caller's semantic patch body (without target/expected); fill fresh workflow/root/content expected revisions. */
    async patchWorkflow(taskId, patch) {
        if (!taskId?.trim())
            throw new XinzhiXiezuoError("ARGUMENT_ERROR", "workflow patch 需要任务 objectId。");
        const prepared = await this.prepareWorkflowPatch(taskId, patch);
        const identity = newOperationIdentity();
        const result = await this.sendOperationCommand({ schemaVersion: "collaboration-command-v1", ...identity, kind: "workflow",
            target: taskId, expected: prepared.expected, input: prepared.input }, identity.operationId);
        const revision = result.workflow?.revision;
        if (!revision)
            throw new XinzhiXiezuoError("INVALID_RESPONSE", "workflow/patch 回执缺少新 workflow revision。");
        const view = await this.getWorkflow(taskId, { revision, limit: 200 });
        return { operationId: identity.operationId, result, workflow: view };
    }
    /** Low-level namespace matching the documented high-level lifecycle names. */
    step = {
        show: (stepId, options) => this.stepShow(stepId, options),
        start: (stepId, text) => this.stepStart(stepId, text),
        progress: (stepId, input) => this.stepProgress(stepId, input),
        updateContent: (stepId, input, options = {}) => this.stepContent(stepId, input, options),
        content: (stepId, input, options = {}) => this.stepContent(stepId, input, options),
        complete: (stepId, text) => this.stepComplete(stepId, text),
        skip: (stepId, text) => this.stepSkip(stepId, text),
        status: (stepId, input) => this.stepStatus(stepId, input),
    };
    workflow = {
        create: (draft, note = "") => this.createWorkflow(draft, note),
        patch: (taskId, patch) => this.patchWorkflow(taskId, patch),
    };
}
