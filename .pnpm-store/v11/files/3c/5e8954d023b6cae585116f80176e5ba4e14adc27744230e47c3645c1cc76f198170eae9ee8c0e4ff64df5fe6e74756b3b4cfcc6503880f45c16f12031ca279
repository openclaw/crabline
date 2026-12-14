import { type RTCCallCapability, type RTCCallIntent, type Transport, type SlotDescription } from "./types.ts";
import { type MatrixEvent } from "../models/event.ts";
import { type RtcMembershipData, type SessionMembershipData } from "./membershipData/index.ts";
/**
 * The default duration in milliseconds that a membership is considered valid for.
 * Ordinarily the client responsible for the session will update the membership before it expires.
 * We use this duration as the fallback case where stale sessions are present for some reason.
 */
export declare const DEFAULT_EXPIRE_DURATION: number;
/**
 * Describes the source event type that provided the membership data.
 */
declare enum MembershipKind {
    /**
     * The modern MSC4143 format event.
     */
    RTC = "rtc",
    /**
     * The legacy call event type.
     */
    Session = "session"
}
type MembershipData = {
    kind: MembershipKind.RTC;
    data: RtcMembershipData;
} | {
    kind: MembershipKind.Session;
    data: SessionMembershipData;
};
type LimitedEvent = Pick<MatrixEvent, "getId" | "getSender" | "getTs" | "getType" | "getContent">;
export declare class CallMembership {
    /** The Matrix event that this membership is based on */
    private readonly matrixEvent;
    private readonly membershipData;
    /**
     * Possible identities which this member may have on the backends of
     * their published transports.
     */
    readonly backendIdentities: string[];
    /**
     * @deprecated Check the backend for the existence of any of
     * {@link backendIdentities} instead.
     */
    readonly rtcBackendIdentity: string;
    /**
     * Parse the membershipdata from a call membership event.
     * @param matrixEvent The Matrix event to read.
     * @returns MembershipData in either MembershipKind.RTC or MembershipKind.Session format.
     * @throws If the content is neither format.
     */
    static membershipDataFromMatrixEvent(matrixEvent: LimitedEvent): MembershipData;
    /**
     * Parse the contents of a MatrixEvent and create a CallMembership instance.
     * @param matrixEvent The Matrix event to read.
     */
    static parseFromEvent(matrixEvent: LimitedEvent): Promise<CallMembership>;
    static equal(a?: CallMembership, b?: CallMembership): boolean;
    private logger;
    /** The parsed data from the Matrix event.
     * To access checked eventId and sender from the matrixEvent.
     * Class construction will fail if these values cannot get obtained. */
    private readonly matrixEventData;
    /**
     * Use `parseFromEvent`.
     * Constructor should only be used by tests.
     * @private
     */
    constructor(
    /** The Matrix event that this membership is based on */
    matrixEvent: LimitedEvent, membershipData: MembershipData, 
    /**
     * Possible identities which this member may have on the backends of
     * their published transports.
     */
    backendIdentities: string[], 
    /**
     * @deprecated Check the backend for the existence of any of
     * {@link backendIdentities} instead.
     */
    rtcBackendIdentity: string);
    /** @deprecated use userId instead */
    get sender(): string;
    get userId(): string;
    get eventId(): string;
    /**
     * The ID of the MatrixRTC slot that this membership belongs to (format `{application}#{id}`).
     * This is computed in case SessionMembershipData is used.
     */
    get slotId(): string;
    get deviceId(): string;
    /**
     * The stable call intent this member advertises, or `undefined` if none.
     *
     * @experimental Part of [MSC4196](https://github.com/matrix-org/matrix-spec-proposals/pull/4196).
     */
    get intent(): RTCCallIntent | undefined;
    /**
     * The unstable call intent this member advertises, or `undefined` if none.
     *
     * @experimental Part of [MSC4196](https://github.com/matrix-org/matrix-spec-proposals/pull/4196).
     * @deprecated Use {@link CallMembership.intent} instead.
     */
    get callIntent(): RTCCallIntent | undefined;
    get callCapabilities(): RTCCallCapability[] | undefined;
    /**
     * Parsed `slot_id` (format `{application}#{id}`) into its components (application and id).
     */
    get slotDescription(): SlotDescription;
    /**
     * Information about the application being used for the RTC session.
     * May contain extra keys specific to the application.
     */
    get applicationData(): {
        type: string;
        [key: string]: unknown;
    };
    /** @deprecated scope is not used and will be removed in future versions. replaced by application specific types.*/
    get scope(): SessionMembershipData["scope"] | undefined;
    /**
     * This computes the membership ID for the membership.
     * For the sticky event based rtcSessionData this is trivial it is `member.id`.
     * This is not supposed to be used to identity on an rtc backend. This is just a nuance for
     * a generated (sha256) anonymised identity. Only send {@link backendIdentities} to any rtc backend service.
     *
     * For the legacy sessionMemberEvents it is a bit more complex. Here we sometimes do not have this data
     * in the event content and we expected the SFU and the client to use `${this.matrixEventData.sender}:${data.device_id}`.
     *
     * So if there is no membershipID we use the hard coded jwt id default (`${this.matrixEventData.sender}:${data.device_id}`)
     * value (used until version 0.16.0)
     *
     * It is also possible for a session event to set a custom membershipID. in that case this will be used.
     */
    get memberId(): string;
    createdTs(): number;
    /**
     * Gets the absolute expiry timestamp of the membership.
     * @returns The absolute expiry time of the membership as a unix timestamp in milliseconds or undefined if not applicable
     */
    getAbsoluteExpiry(): number | undefined;
    /**
     * @returns The number of milliseconds until the membership expires or undefined if applicable
     * @deprecated Not used by RTC events.
     */
    getMsUntilExpiry(): number | undefined;
    /**
     * @returns true if the membership has expired, otherwise false
     */
    isExpired(): boolean;
    /**
     * Gets the primary transport used by this call membership to publish media.
     *
     * For RTC membership (m.rtc.member), the transport is computed from the `transports.published` array.
     * For legacy session membership (m.call.member), in turn, the transport is computed from the `foci_preferred`
     * array.
     *
     * Regardless of the membership kind, the transport is chosen in the following sequence:
     *
     * 1. Return the first `m.livekit` transport from the array if there is one.
     * 2. Otherwise, return the first `livekit` transport from the array if there is one.
     * 3. Otherwise, return the first element of the array.
     *
     * @param _oldestMembership Deprecated and unused.
     *
     * @returns The transport this membership uses to publish media.
     *
     * @experimental Part of [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
     */
    getTransport(_oldestMembership?: CallMembership): Transport | undefined;
    /**
     * The value of the `transports.published` field for RTC memberships (m.rtc.member).
     * Or the value of the `foci_preferred` field for legacy session memberships (m.call.member).
     */
    get transports(): Transport[];
}
export {};
//# sourceMappingURL=CallMembership.d.ts.map