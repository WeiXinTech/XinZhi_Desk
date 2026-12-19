export class XinzhiXiezuoError extends Error {
    code;
    status;
    details;
    requestId;
    operationId;
    body;
    constructor(code, message, options = {}) {
        super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
        this.name = "XinzhiXiezuoError";
        this.code = code;
        this.status = options.status;
        this.details = options.details;
        this.requestId = options.requestId;
        this.operationId = options.operationId;
        this.body = options.body;
    }
}
export function isXinzhiXiezuoError(value) {
    return value instanceof XinzhiXiezuoError;
}
export function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}
