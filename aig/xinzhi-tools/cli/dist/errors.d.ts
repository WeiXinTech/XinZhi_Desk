export interface XinzhiErrorOptions {
    status?: number;
    details?: unknown;
    requestId?: string | null;
    operationId?: string;
    cause?: unknown;
    body?: unknown;
}
export declare class XinzhiXiezuoError extends Error {
    readonly code: string;
    readonly status?: number;
    readonly details?: unknown;
    readonly requestId?: string | null;
    readonly operationId?: string;
    readonly body?: unknown;
    constructor(code: string, message: string, options?: XinzhiErrorOptions);
}
export declare function isXinzhiXiezuoError(value: unknown): value is XinzhiXiezuoError;
export declare function errorMessage(error: unknown): string;
