import _objectSpread from "@babel/runtime/helpers/objectSpread2";
/*
Copyright 2023-2026 The Matrix.org Foundation C.I.C.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

import { EventTimeline } from "../models/event-timeline.js";
import { EventType, RelationType } from "../@types/event.js";
import { CallMembership } from "./CallMembership.js";
import { isLeftMembershipContent } from "./membershipData/index.js";
import { isSlotOpen, slotIdToDescription } from "./utils.js";

/**
 * The mxID, deviceId and membership timestamp of a RTC session participant.
 */

/**
 * A type representing the information needed to decrypt video streams.
 */

/**
 * The information about the key used to encrypt video streams.
 */

/**
 * The content of an `m.rtc.encryption_key` to-device event (sent with the unstable type
 * {@link EventType.CallEncryptionKeysPrefix}).
 *
 * @experimental Part of [MSC4143](https://github.com/matrix-org/matrix-spec-proposals/pull/4143).
 */

/**
 * The key material shared in an `m.rtc.encryption_key` to-device event.
 *
 * @experimental Part of [MSC4143](https://github.com/matrix-org/matrix-spec-proposals/pull/4143).
 */

/**
 * @deprecated Use `RTCNotificationType` instead.
 */

/**
 * @deprecated Use `IRTCNotificationContent` instead.
 */

/**
 * Represents the intention of the call from the perspective of the sending user.
 * May be any string, although `"m.audio"` and `"m.video"` are the stable values
 * specified in MSC4196.
 *
 * @experimental Part of [MSC4196](https://github.com/matrix-org/matrix-spec-proposals/pull/4196).
 */

/**
 * Represents one kind of media a member's device is capable of handling.
 * May be any string, although `"m.render_audio"` and `"m.render_video"` are commonly accepted values.
 */

/**
 * The maximum `lifetime` of an RTC notification as per MSC4075. Larger values are capped to this.
 *
 * Exported for use within the js-sdk only. Not re-exported from `matrixrtc/index.ts`.
 * @internal
 */
export const RTC_NOTIFICATION_MAX_LIFETIME_MS = 2 * 60 * 1000; // 2 minutes

/**
 * The maximum amount by which a notification's `sender_ts` may lie ahead of its `origin_server_ts`
 * before the `lifetime` is measured from `origin_server_ts` instead, as per MSC4075.
 *
 * Exported for use within the js-sdk only. Not re-exported from `matrixrtc/index.ts`.
 * @internal
 */
export const RTC_NOTIFICATION_MAX_SENDER_TS_AHEAD_MS = 20 * 1000; // 20 seconds

/**
 * The context that is needed to evaluate the MSC4075 rules for receiving notifications.
 */

/**
 * Computes the absolute timestamp at which an RTC notification stops being valid, as per MSC4075.
 *
 * The `lifetime` is measured from `sender_ts` unless `sender_ts` lies more than 20 seconds ahead of
 * `origin_server_ts`, in which case it is measured from `origin_server_ts` instead. Regardless of the basis,
 * the remaining lifetime is capped at 2 minutes.
 *
 * @param content The notification content.
 * @param originServerTs The `origin_server_ts` of the notification event.
 * @param now The current time in milliseconds since the epoch. Defaults to `Date.now()`.
 * @returns The timestamp (in milliseconds since the epoch) at which the notification expires.
 */
export function getCallNotificationExpiry(content, originServerTs, now = Date.now()) {
  const basis = content.sender_ts - originServerTs > RTC_NOTIFICATION_MAX_SENDER_TS_AHEAD_MS ? originServerTs : content.sender_ts;
  return Math.min(basis + content.lifetime, now + RTC_NOTIFICATION_MAX_LIFETIME_MS);
}

/**
 * The subset of a notification event that {@link parseCallNotificationContent} needs.
 */

/**
 * Whether the content marks a withdrawn sticky event (MSC4354), i.e. it is empty apart from the sticky key.
 */
function isWithdrawal(content) {
  return Object.keys(content).every(key => key === "msc4354_sticky_key");
}
function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

/**
 * Looks up a legacy `m.call.member` state event by ID in the room's current state.
 *
 * @returns The event, or `undefined` if no current membership state event has that ID.
 */
function findMembershipStateEvent(room, eventId) {
  const roomState = room.getLiveTimeline().getState(EventTimeline.FORWARDS);
  return roomState?.getStateEvents(EventType.GroupCallMemberPrefix).find(event => event.getId() === eventId);
}

/**
 * Determines the ID of the slot that a notification invites to.
 *
 * Notifications predating the `slot_id` property instead carry an `m.reference` relation to the sender's
 * membership event.
 *
 * @throws if the slot can't be determined.
 * @returns A promise resolving to the slot ID.
 */
async function resolveSlotId(content, room) {
  if (typeof content["slot_id"] === "string") {
    // Throws if the ID is malformed, e.g. because it contains more than one "#".
    slotIdToDescription(content["slot_id"]);
    return content["slot_id"];
  }
  if (content["slot_id"] !== undefined) throw new Error("Invalid slot_id");
  const relation = content["m.relates_to"];
  const membershipEventId = relation?.rel_type === RelationType.Reference ? relation.event_id : undefined;
  if (typeof membershipEventId !== "string") {
    throw new Error("Missing slot_id and no m.reference relation to derive it from");
  }
  const membershipEvent = findMembershipStateEvent(room, membershipEventId);
  if (!membershipEvent) {
    throw new Error(`Missing slot_id and referenced event ${membershipEventId} is not a current membership`);
  }
  try {
    return (await CallMembership.parseFromEvent(membershipEvent)).slotId;
  } catch (cause) {
    throw new Error(`Missing slot_id and referenced event ${membershipEventId} is not a valid membership`, {
      cause
    });
  }
}

/**
 * Parses the content of a received `org.matrix.msc4075.rtc.notification` event.
 *
 * This checks that the content matches the schema of MSC4075, caps `lifetime` to 2 minutes and applies
 * the rules for receiving invites from MSC4075.
 * The notification is only considered valid if all of the following hold:
 * - It wasn't sent by the receiving user.
 * - It is the current entry in the room's sticky event map for its sender and slot and isn't a withdrawal.
 * - The slot it refers to exists and is open.
 * - Its lifetime hasn't elapsed (see {@link getCallNotificationExpiry}).
 * - Its `m.mentions` target the receiving user, either directly or via a room mention that the sender is
 *   allowed to trigger.
 * - The receiving user has no joined `m.rtc.member` event for the slot in the sticky event map.
 * - Any left `m.rtc.member` event of the receiving user for the slot predates the notification.
 * - The receiving user has no sticky decline event referencing the notification.
 *
 * @param event The notification event.
 * @param context The context needed to evaluate the receiving rules.
 * @throws if the content is malformed or the notification isn't valid.
 * @returns A promise resolving to the parsed content.
 */
export async function parseCallNotificationContent(event, context) {
  if (event.getType() !== EventType.RTCNotification) {
    throw new Error(`Event ${event.getId()} is not an ${EventType.RTCNotification} event`);
  }
  const content = event.getContent();
  if (isWithdrawal(content)) {
    throw new Error("Notification was withdrawn");
  }
  const slotId = await resolveSlotId(content, context.room);
  // The sticky key is only validated when present. A notification predating it can still be valid, and one
  // carrying the wrong key is filed under that key in the sticky event map, so the lookup below rejects it.
  if (content["msc4354_sticky_key"] !== undefined && content["msc4354_sticky_key"] !== slotId) {
    throw new Error("msc4354_sticky_key must be equal to slot_id");
  }
  if (!isNonNegativeInteger(content["sender_ts"])) {
    throw new Error("Missing or invalid sender_ts");
  }
  if (!isNonNegativeInteger(content["lifetime"])) {
    throw new Error("Missing or invalid lifetime");
  }
  const mentions = content["m.mentions"];
  if (typeof mentions !== "object" || mentions === null) {
    throw new Error("Missing or malformed m.mentions");
  }
  if (mentions.room !== undefined && typeof mentions.room !== "boolean") {
    throw new Error("malformed m.mentions.room");
  }
  if (mentions.user_ids !== undefined && (!Array.isArray(mentions.user_ids) || !mentions.user_ids.every(userId => typeof userId === "string"))) {
    throw new Error("malformed m.mentions.user_ids");
  }
  if (mentions.room !== true && !mentions.user_ids?.length) {
    throw new Error("m.mentions must target either the room or at least one user");
  }
  const parsed = _objectSpread(_objectSpread({}, content), {}, {
    slot_id: slotId,
    lifetime: Math.min(content["lifetime"], RTC_NOTIFICATION_MAX_LIFETIME_MS)
  });
  await checkCallNotificationReceivingRules(parsed, event, context);
  return parsed;
}

/**
 * Applies the MSC4075 rules for receiving invites to an already schema-validated notification.
 * @throws if any of the rules is violated.
 */
async function checkCallNotificationReceivingRules(content, event, {
  room,
  userId,
  now = Date.now()
}) {
  const eventId = event.getId();
  const sender = event.getSender();
  if (eventId === undefined || sender === undefined) {
    throw new Error("Notification event is missing its event ID or sender");
  }
  const originServerTs = event.getTs();
  const slotId = content.slot_id;
  if (sender === userId) {
    throw new Error("Notification was sent by the receiving user");
  }

  // A notification that wasn't delivered as a sticky event can't be superseded or withdrawn, so there is
  // nothing to check. It isn't in the sticky event map either, which is why this can't be checked blindly.
  if (event.unstableStickyInfo !== undefined) {
    if (room._unstable_getKeyedStickyEvent(sender, event.getType(), slotId)?.getId() !== eventId) {
      throw new Error("Notification is not the current sticky event for its sender and slot");
    }
  }

  // `isSlotOpen` returns undefined when no slot event exists at all, which is just as disqualifying.
  if (!isSlotOpen(room, slotIdToDescription(slotId))) {
    throw new Error(`Slot ${slotId} does not exist or is closed`);
  }
  const roomState = room.getLiveTimeline().getState(EventTimeline.FORWARDS);
  if (now >= getCallNotificationExpiry(content, originServerTs, now)) {
    throw new Error("Notification has expired");
  }
  const mentions = content["m.mentions"];
  const mentionsUser = mentions.user_ids?.includes(userId) ?? false;
  const mentionsRoom = mentions.room === true && (roomState?.mayTriggerNotifOfType("room", sender) ?? false);
  if (!mentionsUser && !mentionsRoom) {
    throw new Error("Notification does not mention the receiving user");
  }
  for (const membershipEvent of ownMembershipEvents(room, userId)) {
    const membershipContent = membershipEvent.getContent();
    if (isLeftMembershipContent(membershipContent)) {
      if (membershipContent.slot_id === slotId && membershipEvent.getTs() >= originServerTs) {
        throw new Error(`Receiving user left slot ${slotId} after the notification was sent`);
      }
    } else if (await isJoinedToSlot(membershipEvent, slotId, now)) {
      throw new Error(`Receiving user is already joined to slot ${slotId}`);
    }
  }
  if (hasDeclined(room, userId, eventId)) {
    throw new Error("Receiving user declined the notification");
  }
}

/**
 * Yields the receiving user's own MatrixRTC membership events, from both the sticky event map and the legacy
 * member state events. Sessions that don't use sticky events keep membership in state, so both have to be
 * consulted to tell whether the user is in a session.
 *
 * @yields the user's own `m.rtc.member` and `m.call.member` events.
 */
function* ownMembershipEvents(room, userId) {
  for (const stickyEvent of room._unstable_getStickyEvents()) {
    if (stickyEvent.getType() === EventType.RTCMembership && stickyEvent.getSender() === userId) {
      yield stickyEvent;
    }
  }
  const roomState = room.getLiveTimeline().getState(EventTimeline.FORWARDS);
  for (const stateEvent of roomState?.getStateEvents(EventType.GroupCallMemberPrefix) ?? []) {
    if (stateEvent.getSender() === userId) yield stateEvent;
  }
}

/**
 * Whether the given membership event places its sender in the given slot, i.e. it is a valid, unexpired
 * membership for that slot.
 */
async function isJoinedToSlot(membershipEvent, slotId, now) {
  let membership;
  try {
    membership = await CallMembership.parseFromEvent(membershipEvent);
  } catch {
    // Not a membership we understand, so it doesn't place the user anywhere.
    return false;
  }
  if (membership.slotId !== slotId) return false;

  // Legacy memberships go stale when the client that sent them disappears without leaving. Honouring an
  // expired one would suppress notifications for hours.
  const expiry = membership.getAbsoluteExpiry();
  return expiry === undefined || expiry > now;
}

/**
 * Whether the receiving user has declined the given notification.
 *
 * Declines are looked up both through their `m.reference` relation and in the sticky event map. Relations
 * cover declines that couldn't be sent as sticky events, but only see events that reached the timeline. A
 * sticky decline delivered after a gappy or initial sync arrives via the sticky section instead, so it is
 * only in the map.
 */
function hasDeclined(room, userId, eventId) {
  const declines = room.getUnfilteredTimelineSet().relations.getChildEventsForEvent(eventId, RelationType.Reference, EventType.RTCDecline);
  if (declines?.getRelations().some(decline => decline.getSender() === userId)) return true;

  // Declines are keyed on the event ID of the notification they decline.
  return room._unstable_getKeyedStickyEvent(userId, EventType.RTCDecline, eventId) !== undefined;
}

/**
 * Interface for `org.matrix.msc4075.rtc.notification` events.
 * Don't cast event content to this directly. Use `parseCallNotificationContent` instead to validate the content first.
 */

/**
 * MSC4310 decline event content for `org.matrix.msc4310.rtc.decline`.
 * Sent as a standard m.reference relation to an `org.matrix.msc4075.rtc.notification` event.
 */

export let Status = /*#__PURE__*/function (Status) {
  Status["Disconnected"] = "Disconnected";
  Status["Connecting"] = "Connecting";
  Status["Connected"] = "Connected";
  Status["Disconnecting"] = "Disconnecting";
  Status["Unknown"] = "Unknown";
  return Status;
}({});

/**
 * A type collecting call encryption statistics for a session.
 */

export const isMyMembership = (m, userId, deviceId) => m.sender === userId && m.deviceId === deviceId;

/**
 *  A RTC transport is a JSON object that describes how to connect to a RTC member.
 */

/**
 * Event content for `org.matrix.msc4143.rtc.slot` state events.
 */

/**
 * Content of the `application` object within `org.matrix.msc4143.rtc.slot` events.
 */

export const RTC_SLOT_ENCRYPTION_PER_MEMBER = "org.matrix.msc4143.per_member";

/**
 * Content of the `encryption` object within `org.matrix.msc4143.rtc.slot` events.
 */

/**
 * The session description is used to identify a session. Used in the state event.
 */
//# sourceMappingURL=types.js.map