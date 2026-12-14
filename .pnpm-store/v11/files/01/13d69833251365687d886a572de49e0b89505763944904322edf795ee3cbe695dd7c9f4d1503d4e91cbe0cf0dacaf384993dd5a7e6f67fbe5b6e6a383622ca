import { type RTCCallIntent } from "./types.ts";
/**
 * The member intends to join the call sending audio only.
 *
 * @experimental Part of [MSC4196](https://github.com/matrix-org/matrix-spec-proposals/pull/4196).
 */
export declare const RTC_CALL_INTENT_AUDIO = "m.audio";
/**
 * The member intends to join the call with both audio and video.
 *
 * @experimental Part of [MSC4196](https://github.com/matrix-org/matrix-spec-proposals/pull/4196).
 */
export declare const RTC_CALL_INTENT_VIDEO = "m.video";
/**
 * If the input is an unstable call intent (`audio` or `video`), maps it to the stable intent (`m.audio` or `m.video`).
 * Otherwise, returns the intent unchanged.
 *
 * @experimental Part of [MSC4196](https://github.com/matrix-org/matrix-spec-proposals/pull/4196).
 */
export declare function toStableCallIntent(intent: RTCCallIntent | undefined): RTCCallIntent | undefined;
/**
 * If the input is a stable call intent (`m.audio` or `m.video`), maps it to the unstable intent (`audio` or `video`).
 * Otherwise, returns the intent unchanged.
 *
 * @experimental Part of [MSC4196](https://github.com/matrix-org/matrix-spec-proposals/pull/4196).
 */
export declare function toUnstableCallIntent(intent: RTCCallIntent | undefined): RTCCallIntent | undefined;
//# sourceMappingURL=CallIntent.d.ts.map