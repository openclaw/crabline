/*
Copyright 2025 New Vector Ltd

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

/**
 * The type of the LiveKit transport as defined in the stable version of
 * [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 *
 * @experimental Part of [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 */
export const LIVEKIT_TRANSPORT_TYPE = "m.livekit";

/**
 * The type of the LiveKit transport used by implementations of earlier versions of
 * [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 *
 * @experimental Part of [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 */
export const LEGACY_LIVEKIT_TRANSPORT_TYPE = "livekit";

/**
 * @deprecated Use {@link UnstableLivekitTransport} instead, which has multiple
 *   variants to support the migration to newer versions of MSC4195.
 */

/**
 * @deprecated Use {@link isUnstableLivekitTransport} instead.
 */
export const isLivekitTransport = object => {
  if (typeof object !== "object" || object === null) return false;
  const transport = object;
  return transport.type === "livekit" && typeof transport.livekit_service_url === "string";
};

/**
 * @experimental Part of [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 */

/**
 * Any LiveKit transport that can be advertised by a homeserver or published by
 * a session member: `url` only, `livekit_service_url` only, or both during the
 * migration.
 *
 * It uses the `Unstable` prefix as it includes the `livekit` type and the
 * `livekit_service_url` case which are only here for compatibility reasons.
 *
 * @experimental Part of [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 */

export const isUnstableLivekitTransport = object => {
  if (typeof object !== "object" || object === null) return false;
  const transport = object;
  if (transport.type !== LIVEKIT_TRANSPORT_TYPE && transport.type !== LEGACY_LIVEKIT_TRANSPORT_TYPE) return false;
  if (!("url" in transport || "livekit_service_url" in transport)) return false;
  if ("url" in transport && typeof transport.url !== "string") return false;
  if ("livekit_service_url" in transport && typeof transport.livekit_service_url !== "string") return false;
  // `server_name` only has meaning alongside `url`. It names the homeserver associated with the URL.
  if ("server_name" in transport && (typeof transport.server_name !== "string" || !("url" in transport))) return false;
  return true;
};

/**
 * A LiveKit transport with an SFU WebSocket `url`.
 *
 * @experimental Part of [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 */

/**
 * Checks whether an object represents a LiveKit transport with an SFU WebSocket `url`.
 *
 * @experimental Part of [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 */
export const isUnstableLivekitTransportWithUrl = object => isUnstableLivekitTransport(object) && "url" in object;

/**
 * Selects the LiveKit transport to use from a list of advertised transports. Picks the first
 * `m.livekit` transport, otherwise the first `livekit` transport.
 *
 * @returns The selected transport.
 *
 * @experimental Part of [MSC4195](https://github.com/matrix-org/matrix-spec-proposals/pull/4195).
 */
export function selectLivekitTransport(transports) {
  const livekitTransports = transports.filter(isUnstableLivekitTransport);
  return livekitTransports.find(t => t.type === LIVEKIT_TRANSPORT_TYPE) ??
  // will be a LEGACY_LIVEKIT_TRANSPORT_TYPE because we checked `isUnstableLivekitTransport` before.
  livekitTransports[0];
}

/**
 * @deprecated this is just needed for the old focus active / focus fields of a call membership.
 * Not needed for new implementations.
 */

/**
 * @deprecated see LivekitFocusSelection
 */
export const isLivekitFocusSelection = object => object.type === "livekit" && "focus_selection" in object;

/**
 * The body of a request to the LiveKit `get_token` endpoint (MSC4195).
 *
 * Declared as a type alias rather than an interface so that it can be passed to the widget API
 * (MSC4533), which expects request data to be assignable to an index signature.
 */

/**
 * The response of the LiveKit `get_token` endpoint (MSC4195).
 */

/**
 * The body of a request to the LiveKit `delegate_delayed_leave` endpoint (MSC4195).
 *
 * Declared as a type alias rather than an interface so that it can be passed to the widget API
 * (MSC4533), which expects request data to be assignable to an index signature.
 */
//# sourceMappingURL=LivekitTransport.js.map