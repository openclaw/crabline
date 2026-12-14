import _defineProperty from "@babel/runtime/helpers/defineProperty";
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

import { ClientEvent } from "../client.js";
import { TypedEventEmitter } from "../models/typed-event-emitter.js";
import { MatrixRTCSession, MatrixRTCSessionEvent } from "./MatrixRTCSession.js";
import { computeSlotId } from "./utils.js";
export let MatrixRTCSessionManagerEvents = /*#__PURE__*/function (MatrixRTCSessionManagerEvents) {
  // A member has joined the MatrixRTC session, creating an active session in a room where there wasn't previously
  MatrixRTCSessionManagerEvents["SessionStarted"] = "session_started";
  // All participants have left a given MatrixRTC session.
  MatrixRTCSessionManagerEvents["SessionEnded"] = "session_ended";
  return MatrixRTCSessionManagerEvents;
}({});
/**
 * Holds all active MatrixRTC session objects and creates new ones as events arrive.
 * One `MatrixRTCSessionManager` is required for each MatrixRTC sessionDescription (application, session id) that the client wants to support.
 * If no application type is specified in the constructor, the default is "m.call".
 *
 * This interface is UNSTABLE and may change without warning.
 */
export class MatrixRTCSessionManager extends TypedEventEmitter {
  constructor(rootLogger, client, slotDescription = {
    application: "m.call",
    id: "ROOM"
  } // Default to the Matrix Call application
  ) {
    super();
    // All the room-scoped sessions we know about. This will include any where the app
    // has queried for the MatrixRTC sessions in a room, whether it's ever had any members
    // or not). We keep a (lazily created) session object for every room to ensure that there
    // is only ever one single room session object for any given room for the lifetime of the
    // client: that way there can never be any code holding onto a stale object that is no
    // longer the correct session object for the room.
    _defineProperty(this, "roomSessions", new Map());
    // Our MembershipsChanged listener on each session in `roomSessions`, so that we can remove it again.
    _defineProperty(this, "sessionListeners", new Map());
    _defineProperty(this, "logger", void 0);
    _defineProperty(this, "onRoom", room => {
      this.getRoomSession(room);
    });
    _defineProperty(this, "onDeleteRoom", roomId => {
      const session = this.roomSessions.get(roomId);
      if (!session) return;
      this.removeRoomSession(roomId);
      // We emit SessionStarted exactly when a session's memberships go from empty to non-empty,
      // so a session with members is one we have reported as started: tell consumers it's over.
      if (session.memberships.length > 0) {
        this.logger.trace(`Session ended for ${roomId} (room deleted)`);
        this.emit(MatrixRTCSessionManagerEvents.SessionEnded, roomId, session);
      }
    });
    this.client = client;
    this.slotDescription = slotDescription;
    this.logger = rootLogger.getChild(`[MatrixRTCSessionManager ${computeSlotId(slotDescription)}]`);
  }
  start() {
    // We shouldn't need to null-check here, but matrix-client.spec.ts mocks getRooms
    // returning nothing, and breaks tests if you change it to return an empty array :'(
    for (const room of this.client.getRooms() ?? []) {
      this.getRoomSession(room);
    }
    this.client.on(ClientEvent.Room, this.onRoom);
    this.client.on(ClientEvent.DeleteRoom, this.onDeleteRoom);
  }
  stop() {
    for (const roomId of this.roomSessions.keys()) {
      this.removeRoomSession(roomId);
    }
    this.client.off(ClientEvent.Room, this.onRoom);
    this.client.off(ClientEvent.DeleteRoom, this.onDeleteRoom);
  }

  /**
   * Gets the main MatrixRTC session for a room, or undefined if there is
   * no current session
   */
  getActiveRoomSession(room) {
    return this.roomSessions.get(room.roomId);
  }

  /**
   * Reads the current slot state event's content for the given room's session.
   *
   * @returns The slot event's content, or `undefined` if no slot event exists for the session.
   */
  getRtcSlot(room) {
    return this.getRoomSession(room).getRtcSlot();
  }

  /**
   * Whether the given room's slot is closed.
   *
   * @returns `true` if the slot is closed, `false` if the slot is open or `undefined`
   * if no slot exists.
   */
  isSlotClosed(room) {
    return this.getRoomSession(room).isSlotClosed();
  }

  /**
   * Gets the main MatrixRTC session for a room, returning an empty session
   * if no members are currently participating
   */
  getRoomSession(room) {
    let session = this.roomSessions.get(room.roomId);
    if (!session) {
      session = MatrixRTCSession.sessionForSlot(this.client, room, this.slotDescription);
      this.roomSessions.set(room.roomId, session);
      // A session starts with no memberships and keeps them up to date itself (its first calculation is
      // still pending at this point), so every 0 <-> N change in its memberships reaches this listener.
      const listener = this.onMembershipsChanged.bind(this, room.roomId, session);
      this.sessionListeners.set(session, listener);
      session.on(MatrixRTCSessionEvent.MembershipsChanged, listener);
    }
    return session;
  }
  removeRoomSession(roomId) {
    const session = this.roomSessions.get(roomId);
    if (!session) return;
    // Remove our listener first, so we don't emit anything for a calculation still in progress.
    const listener = this.sessionListeners.get(session);
    if (listener) session.off(MatrixRTCSessionEvent.MembershipsChanged, listener);
    this.sessionListeners.delete(session);
    this.roomSessions.delete(roomId);
    void session.stop();
  }
  onMembershipsChanged(roomId, session, oldMemberships, newMemberships) {
    if (oldMemberships.length > 0 && newMemberships.length === 0) {
      this.logger.trace(`Session ended for ${roomId}`);
      this.emit(MatrixRTCSessionManagerEvents.SessionEnded, roomId, session);
    } else if (oldMemberships.length === 0 && newMemberships.length > 0) {
      this.logger.trace(`Session started for ${roomId} (${newMemberships.length} members)`);
      this.emit(MatrixRTCSessionManagerEvents.SessionStarted, roomId, session);
    }
  }
}
//# sourceMappingURL=MatrixRTCSessionManager.js.map