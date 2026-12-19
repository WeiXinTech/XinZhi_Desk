import type { AvailableStatusView, CategoryMetadata, CollaborationCapabilities, CollaborationObjectView, CollaborationResult, CollaborationSourceRangeView, CollaborationStatusSemantic, ContentCategory, FieldHintValues, WorkflowLinkView, WorkflowStepStatesView, WorkflowView, WritebackGuideView, CollaborationOrganizationsView } from "./contracts.js";
export type FetchLike = typeof fetch;
export type XiezuoInvocationChannel = "sdk" | "cli" | "http_api" | "api";
export interface XiezuoAgentOptions {
    /** Catalog badge id (for example `dsh`); wins over the display name. */
    badgeId?: string;
    /** Display-name fallback for an Agent not registered in the catalog. */
    displayName?: string;
    /** Aliases for the HTTP header names. */
    agentBadgeId?: string;
    agentDisplayName?: string;
}
export interface XiezuoClientOptions {
    apiBase: string;
    organizationId?: string;
    accessToken: string;
    fetch?: FetchLike;
    /** Called once after a 401 before the request is retried. */
    onUnauthorized?: () => Promise<string | null | undefined>;
    /** Last schema digest persisted by the CLI, used only to detect change. */
    lastSeenSchemaDigest?: string;
    /** User explicitly accepted the current server schema after checking the upgrade. */
    acceptSchemaDrift?: boolean;
    checkSchemaOnWrite?: boolean;
    /** SemVer this CLI sends in every request (defaults to the package version). */
    cliVersion?: string;
    /** Optional SemVer of the Skill currently driving the Agent; sent when known. */
    skillVersion?: string;
    /** Optional Agent identity sent on every request. Display/statistics only.
     * A string is the badge id; an object may carry badgeId and/or displayName.
     * Configure once here instead of per call. */
    agent?: string | XiezuoAgentOptions;
    /** Convenience aliases for the same default Agent identity. */
    agentBadgeId?: string;
    agentDisplayName?: string;
    /** Optional invocation channel claim. The SDK defaults to `sdk`; the CLI
     * uses `cli`; direct HTTP callers send their own header. */
    invocationChannel?: XiezuoInvocationChannel;
    onWarning?: (message: string) => void;
}
export interface ShowStep {
    placementId: string;
    parentPlacementId: string | null;
    objectId: string;
    name: string;
    pin: {
        objectId: string;
        contentRevision: string;
        workflowRevision: string | null;
    };
    currentContentRevision: string | null;
    controlRevision: string | null;
    status: string | null;
    statusRaw: string | null;
    statusCode: string | null;
    semantic: CollaborationStatusSemantic | null;
    statusLabel: string | null;
    availableStatuses: AvailableStatusView[];
    categories: CategoryMetadata[] | null;
    legacyBodyBytes: number;
    progressUpdatedAt: string | null;
    progress: string | null;
    archived: boolean | null;
    deleted: boolean | null;
    pinBehind: boolean | null;
    missingState: boolean;
    dependsOn: string[];
    actions: string[];
    /** Only this step's declared override (defaults stay once at ShowResult.fieldHints). */
    fieldHintsOverride?: Partial<FieldHintValues>;
}
export interface ShowResult {
    schemaVersion: "xinzhi-xiezuo-show-v1";
    taskId: string;
    name: string;
    guideVersion: string;
    capturedAt: string;
    stateCapturedAt: string;
    workflow: {
        revision: string;
        version: number;
        role: string;
        independentTask: boolean;
        rootContentRevision: string;
    };
    root: Record<string, unknown>;
    fieldHints?: unknown;
    links: WorkflowLinkView[];
    dependencies: {
        fromPlacementId: string;
        toPlacementId: string;
        label: string;
    }[];
    steps: ShowStep[];
    warnings: string[];
}
export interface StepReadResult {
    schemaVersion: "xinzhi-xiezuo-step-show-v1";
    objectId: string;
    name: string;
    contentRevision: string;
    controlRevision: string;
    status: string | null;
    statusRaw: string | null;
    statusCode: string | null;
    semantic: CollaborationStatusSemantic;
    statusLabel: string | null;
    availableStatuses: AvailableStatusView[];
    progress: string;
    progressUpdatedAt: string | null;
    archived: boolean;
    deleted: boolean;
    actions: string[];
    category?: ContentCategory;
    label?: string | null;
    requestRevision?: string;
    body?: string;
    range?: CollaborationSourceRangeView["range"] & {
        nextStart: number | null;
    };
    provided?: boolean;
}
export interface StepWriteResult {
    operationId: string;
    result: CollaborationResult;
    selectedStatus?: AvailableStatusView;
    readback: Record<string, unknown>;
    warnings: string[];
}
export interface StepContentResult {
    operationId: string;
    result: CollaborationResult;
    readback: Record<string, unknown>;
    contentRevision: string;
    pinBehind: boolean | null;
    pin?: {
        taskId: string;
        placementId: string;
        contentRevision: string;
    } | null;
    warnings: string[];
}
export interface WorkflowMutationResult {
    operationId: string;
    result: CollaborationResult;
    workflow: WorkflowView;
}
export declare function newOperationIdentity(): {
    operationId: string;
    idempotencyKey: string;
};
export declare class XiezuoClient {
    readonly apiBase: string;
    readonly organizationId?: string;
    readonly warnings: string[];
    readonly agentBadgeId?: string;
    readonly agentDisplayName?: string;
    readonly invocationChannel: XiezuoInvocationChannel;
    schemaDrift?: {
        previous: string;
        current: string;
        message: string;
    };
    private accessToken;
    private readonly fetchImpl;
    private readonly options;
    private schemaPromise?;
    private lastCapabilities?;
    /** Present after verifySchema() succeeds. */
    get verifiedSchemaDigest(): string | undefined;
    constructor(options: XiezuoClientOptions);
    private warning;
    private org;
    private rawRequest;
    private responseJson;
    private throwResponseError;
    private request;
    /** Fetch the generated schema catalog and check its exact UTF-8 SHA-256 against capabilities.schemaDigest. */
    verifySchema(): Promise<CollaborationCapabilities>;
    private performSchemaCheck;
    private ensureWritableSchema;
    capabilities(): Promise<CollaborationCapabilities>;
    organizations(): Promise<CollaborationOrganizationsView>;
    guide(): Promise<WritebackGuideView>;
    getObject(objectId: string): Promise<CollaborationObjectView>;
    getWorkflow(objectId: string, query?: {
        revision?: string;
        cursor?: string;
        limit?: number;
    }): Promise<WorkflowView>;
    getWorkflowProgress(objectId: string, revision: string): Promise<WorkflowStepStatesView>;
    getSource(objectId: string, options: {
        revision?: string;
        category?: ContentCategory;
        start?: number;
        length?: number;
    }): Promise<CollaborationSourceRangeView>;
    command(envelope: Record<string, unknown>): Promise<CollaborationResult>;
    private sendOperationCommand;
    operation(operationId: string): Promise<unknown>;
    /** Read all step index-level facts with exactly three batched reads for ordinary tasks:
     * workflow structure, workflow-progress, and the root object. Never downloads body text. */
    show(taskId: string): Promise<ShowResult>;
    stepShow(stepId: string, options?: {
        category?: ContentCategory;
        revision?: string;
        start?: number;
        length?: number;
    }): Promise<StepReadResult>;
    private summarizeReadback;
    private progressCommand;
    private semanticProgress;
    stepStart(stepId: string, text: string | {
        text: string;
    }): Promise<StepWriteResult>;
    stepComplete(stepId: string, text: string | {
        text: string;
    }): Promise<StepWriteResult>;
    stepSkip(stepId: string, text: string | {
        text: string;
    }): Promise<StepWriteResult>;
    stepProgress(stepId: string, input: {
        text: string;
        status?: string;
    } | string): Promise<StepWriteResult>;
    stepStatus(stepId: string, input: {
        status: string;
        text: string;
    }): Promise<StepWriteResult>;
    private categoryPayload;
    private locateStepPlacement;
    stepContent(stepId: string, input: Partial<Record<ContentCategory, string>>, options?: {
        syncPin?: boolean;
        taskId?: string;
    }): Promise<StepContentResult>;
    /** Reuse workflow/publish-draft with one generated operation identity and read back the new pins. */
    createWorkflow(draft: Record<string, unknown>, note?: string): Promise<WorkflowMutationResult>;
    /** Build the exact workflow/patch command with freshly read expected revisions (no write). */
    prepareWorkflowPatch(taskId: string, patch: Record<string, unknown>): Promise<{
        input: Record<string, unknown>;
        expected: {
            control: string;
        };
        workflow: WorkflowView;
    }>;
    /** Accept caller's semantic patch body (without target/expected); fill fresh workflow/root/content expected revisions. */
    patchWorkflow(taskId: string, patch: Record<string, unknown>): Promise<WorkflowMutationResult>;
    /** Low-level namespace matching the documented high-level lifecycle names. */
    readonly step: {
        show: (stepId: string, options: Parameters<XiezuoClient["stepShow"]>[1]) => Promise<StepReadResult>;
        start: (stepId: string, text: string | {
            text: string;
        }) => Promise<StepWriteResult>;
        progress: (stepId: string, input: {
            text: string;
            status?: string;
        } | string) => Promise<StepWriteResult>;
        updateContent: (stepId: string, input: Partial<Record<ContentCategory, string>>, options?: {
            syncPin?: boolean;
            taskId?: string;
        }) => Promise<StepContentResult>;
        content: (stepId: string, input: Partial<Record<ContentCategory, string>>, options?: {
            syncPin?: boolean;
            taskId?: string;
        }) => Promise<StepContentResult>;
        complete: (stepId: string, text: string | {
            text: string;
        }) => Promise<StepWriteResult>;
        skip: (stepId: string, text: string | {
            text: string;
        }) => Promise<StepWriteResult>;
        status: (stepId: string, input: {
            status: string;
            text: string;
        }) => Promise<StepWriteResult>;
    };
    readonly workflow: {
        create: (draft: Record<string, unknown>, note?: string) => Promise<WorkflowMutationResult>;
        patch: (taskId: string, patch: Record<string, unknown>) => Promise<WorkflowMutationResult>;
    };
}
