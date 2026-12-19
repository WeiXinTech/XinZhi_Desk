import type { AvailableStatusView, CollaborationObjectView, CollaborationStatusSemantic } from "./contracts.js";
type StatusDefaults = CollaborationObjectView["defaults"] | undefined | null;
export declare function availableStatusesFor(defaults: StatusDefaults): AvailableStatusView[];
export declare function presentStatus(status: string | null, defaults: StatusDefaults): {
    statusRaw: string | null;
    statusCode: string | null;
    semantic: CollaborationStatusSemantic;
    statusLabel: string | null;
    availableStatuses: AvailableStatusView[];
};
/** Resolve an explicit available status code, or a semantic name such as running/completed/cancelled. */
export declare function resolveAvailableStatus(defaults: StatusDefaults, wanted: string): AvailableStatusView;
export declare function semanticLabel(semantic: string): string;
export {};
