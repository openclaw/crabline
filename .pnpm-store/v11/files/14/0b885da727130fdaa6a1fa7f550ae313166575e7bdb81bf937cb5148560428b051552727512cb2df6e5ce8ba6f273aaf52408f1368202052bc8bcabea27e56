import { CapabilityPoller } from "./capabilityPoller.ts";
import { type IHttpOpts, type MatrixHttpApi } from "./http-api/index.ts";
import type { Logger } from "./logger.ts";
export interface ICapability {
    enabled: boolean;
}
export interface IChangePasswordCapability extends ICapability {
}
export interface IThreadsCapability extends ICapability {
}
export interface IGetLoginTokenCapability extends ICapability {
}
export interface ISetDisplayNameCapability extends ICapability {
}
export interface ISetAvatarUrlCapability extends ICapability {
}
export interface IProfileFieldsCapability extends ICapability {
}
/**
 * The limits a homeserver enforces on delayed events, as defined by
 * [MSC4140](https://github.com/matrix-org/matrix-spec-proposals/blob/main/proposals/4140-delayed-events-futures.md).
 *
 * A value of `0` in either field means that delayed events are disabled.
 */
export interface IDelayedEventsCapability {
    /** The maximum delay the server allows for a delayed event, in milliseconds. */
    max_delay_ms: number;
    /** The maximum number of delayed events a user may have scheduled at once. */
    max_scheduled: number;
}
export declare enum RoomVersionStability {
    Stable = "stable",
    Unstable = "unstable"
}
export interface IRoomVersionsCapability {
    default: string;
    available: Record<string, RoomVersionStability>;
}
/**
 * A representation of the capabilities advertised by a homeserver as defined by
 * [Capabilities negotiation](https://spec.matrix.org/v1.6/client-server-api/#get_matrixclientv3capabilities).
 */
export interface Capabilities {
    [key: string]: any;
    "m.change_password"?: IChangePasswordCapability;
    "m.room_versions"?: IRoomVersionsCapability;
    "io.element.thread"?: IThreadsCapability;
    "m.get_login_token"?: IGetLoginTokenCapability;
    "org.matrix.msc3882.get_login_token"?: IGetLoginTokenCapability;
    "m.set_displayname"?: ISetDisplayNameCapability;
    "m.set_avatar_url"?: ISetAvatarUrlCapability;
    "uk.tcpip.msc4133.profile_fields"?: IProfileFieldsCapability;
    /**
     * Since Matrix v1.16
     */
    "m.profile_fields"?: IProfileFieldsCapability;
    "m.delayed_events"?: IDelayedEventsCapability;
    "org.matrix.msc4140.delayed_events"?: IDelayedEventsCapability;
}
/**
 * Manages storing and periodically refreshing the server capabilities.
 */
export declare class ServerCapabilities extends CapabilityPoller<Capabilities> {
    constructor(logger: Logger, http: MatrixHttpApi<IHttpOpts & {
        onlyData: true;
    }>);
    /**
     * Fetches the latest server capabilities from the homeserver and returns them, or rejects
     * on failure.
     */
    fetch: () => Promise<Capabilities>;
}
//# sourceMappingURL=serverCapabilities.d.ts.map