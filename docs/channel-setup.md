# Channel Setup

Crabline is a local mock service for OpenClaw channel contracts. It has two
surfaces:

- fixture-level local mocks used directly by the Crabline CLI
- local provider servers that real OpenClaw channel plugins can target

Live channel testing belongs in OpenClaw's live channel adapters. Crabline
belongs in deterministic smoke CI and local QA where the test needs
provider-shaped behavior without external services.

## Provider Shape

Provider ids are local profile names:

```yaml
providers:
  telegram:
    adapter: telegram
```

Fixtures reference provider ids:

```yaml
fixtures:
  - id: telegram-dm
    provider: telegram
```

Use nonblank provider, account, target, channel and thread IDs. Omit optional
settings when you want the default. The same rule applies to recorder paths,
webhook hosts, inbound patterns and entries in filters such as `roomAllowlist`.
Explicit config values take precedence over provider environment defaults.
Unset unused variables such as `MATRIX_USER_ID`, `MATRIX_BASE_URL`,
`TELEGRAM_BOT_USERNAME`, `TELEGRAM_API_BASE_URL`, `DISCORD_APPLICATION_ID`,
`TEAMS_APP_ID` and `WHATSAPP_PHONE_NUMBER_ID` instead of setting them to blank strings.

Built-in adapters infer `platform` from `adapter`. `platform` is required only
for `adapter: script`, where Crabline needs to know which OpenClaw channel the
bridge profile represents.

Each provider selects exactly one adapter and may include only that adapter's
config block. For example, `adapter: slack` may use `slack:`, but it cannot also
contain `telegram:` or `script:`. When migrating an older mixed provider entry,
remove stale config blocks or split them into separate provider ids.

## Built-In Local Mocks

| Adapter      | Default Webhook Path    | Default Port |
| ------------ | ----------------------- | ------------ |
| `discord`    | `/discord/interactions` | `8788`       |
| `feishu`     | `/feishu/webhook`       | `8795`       |
| `googlechat` | `/googlechat/webhook`   | `8792`       |
| `imessage`   | `/imessage/webhook`     | `8796`       |
| `matrix`     | `/matrix/webhook`       | `8797`       |
| `mattermost` | `/mattermost/webhook`   | `8793`       |
| `msteams`    | `/msteams/webhook`      | `8791`       |
| `slack`      | `/slack/events`         | `8787`       |
| `telegram`   | `/telegram/webhook`     | `8790`       |
| `whatsapp`   | `/whatsapp/webhook`     | `8789`       |
| `zalo`       | `/zalo/webhook`         | `8794`       |

`loopback` has no externally meaningful webhook surface and is primarily useful
for local direct adapter checks.

## OpenClaw Support Matrix

`ready` platforms have built-in local mock adapters. `bridge` platforms use the
`script` adapter with commands supplied by the manifest owner.

| Platform        | Status   |
| --------------- | -------- |
| `bluebubbles`   | `bridge` |
| `discord`       | `ready`  |
| `feishu`        | `ready`  |
| `googlechat`    | `ready`  |
| `imessage`      | `ready`  |
| `irc`           | `bridge` |
| `line`          | `bridge` |
| `loopback`      | `ready`  |
| `matrix`        | `ready`  |
| `mattermost`    | `ready`  |
| `msteams`       | `ready`  |
| `nextcloudtalk` | `bridge` |
| `nostr`         | `bridge` |
| `signal`        | `bridge` |
| `slack`         | `ready`  |
| `synologychat`  | `bridge` |
| `telegram`      | `ready`  |
| `tlon`          | `bridge` |
| `twitch`        | `bridge` |
| `webchat`       | `bridge` |
| `whatsapp`      | `ready`  |
| `zalo`          | `ready`  |
| `zalouser`      | `bridge` |

## Mock Config

```yaml
providers:
  slack:
    adapter: slack
    slack:
      recorder:
        path: ./.crabline/recorders/slack.jsonl
      webhook:
        host: 127.0.0.1
        port: 8787
        path: /slack/events
```

Provider credential fields such as `botToken`, `accessToken`, `baseURL`, or
`serverUrl` are optional mock metadata for loopback execution. Externally
reachable Discord webhooks require `publicKey` or `DISCORD_PUBLIC_KEY`.

Optional webhook credentials enforce each provider's native authentication
header before JSON parsing or recorder writes:

- Authenticated external ingress must set `webhook.publicUrl` to an HTTPS URL;
  Google Chat may use its HTTPS `endpointUrl` as the signed public callback
  instead. A non-loopback bind without a public HTTPS endpoint is rejected even
  when request credentials are configured. Plain HTTP is reserved for local
  tests where both the listener host and advertised URL host are loopback; that
  loopback-only case does not require provider callback authentication.
- Discord `publicKey` or `DISCORD_PUBLIC_KEY` verifies
  `X-Signature-Ed25519` over `X-Signature-Timestamp` plus the raw request body.
- Google Chat `endpointUrl` verifies Google ID tokens for the configured HTTP
  audience. `googleChatProjectNumber` selects project-number JWT verification
  instead. Authenticated Pub/Sub delivery uses `pubsubAudience` plus
  `pubsubServiceAccountEmail`; `pubsubAudience` falls back to `endpointUrl`
  when omitted, and `credentials.client_email` remains the service-account
  email fallback when inline credentials are configured. Wrapped Pub/Sub
  `message.data` must be canonical base64 before Google Chat event
  normalization. Direct and wrapped Pub/Sub callbacks are POST-only. Successful
  direct callbacks receive an empty `200` acknowledgement instead of a
  synthetic chat message.
  Google Workspace add-on `chat.messagePayload` events are rejected until the
  adapter can bind the verified request to a configured add-on deployment
  identity.
- Microsoft Teams `appId` or `TEAMS_APP_ID` verifies Bot Connector bearer
  tokens, including the activity channel and exact `serviceUrl`. An `appId` is
  required when the webhook host or advertised callback is non-loopback.
- Matrix webhook ingress currently has no provider-native authentication mode,
  so its listener and any advertised callback must remain loopback-only.
- Mattermost `webhookToken` or `MATTERMOST_TOKEN` verifies the `token` field in
  outgoing webhook form or JSON bodies. The token is removed before recorder
  persistence. Externally reachable callbacks require this token and an HTTPS
  `webhook.publicUrl`. Outgoing webhook ingress is POST-only.
- iMessage webhook ingress currently has no provider-native authentication
  mode, so its listener and any advertised callback must remain loopback-only.
- Feishu `verificationToken` or `FEISHU_VERIFICATION_TOKEN` verifies plaintext
  callback tokens on loopback and remains an additional check when configured
  with encryption. Externally reachable webhooks require `encryptKey` or
  `FEISHU_ENCRYPT_KEY` to verify `X-Lark-Signature` on event callbacks and
  decrypt encrypted envelopes before normalization. Initial encrypted
  `url_verification` challenges may omit signature headers and are accepted
  only when their decrypted token matches the configured verification token.
  Text events must carry `message.content` as valid JSON containing a string
  `text` field; malformed JSON is rejected instead of treated as plaintext.
- Slack `signingSecret` or `SLACK_SIGNING_SECRET` verifies
  `X-Slack-Request-Timestamp` and `X-Slack-Signature`; it is required when the
  webhook host or advertised callback is non-loopback.
- Telegram `secretToken` or `TELEGRAM_WEBHOOK_SECRET_TOKEN` verifies
  `X-Telegram-Bot-Api-Secret-Token`. The value must contain 1-256 letters,
  digits, underscores, or hyphens; control characters are rejected.
- Zalo `webhookSecret` or `ZALO_WEBHOOK_SECRET` verifies
  `X-Bot-Api-Secret-Token`.

Webhook `path` values must already be canonical URL pathnames. Authority-form
paths, dot-segment or backslash traversal, query strings, fragments, spaces,
and other values changed by URL normalization are rejected.

The built-in `whatsapp` adapter implements Meta's GET verification challenge
and requires `X-Hub-Signature-256` on POST requests. Set `whatsapp.appSecret`
and `whatsapp.verifyToken` (or `WHATSAPP_APP_SECRET` and
`WHATSAPP_VERIFY_TOKEN`) before starting its webhook.

## Script Bridge Config

Script providers use only the `script:` config block. Their required `platform`
labels the OpenClaw channel represented by the bridge; it does not allow the
matching built-in block such as `slack:` or `telegram:`. Move any behavior from
those blocks into the commands or command environment when migrating:

Treat manifests containing script providers as executable, trusted code.
Crabline runs their declared commands with the configured environment, so load
them only from sources you trust and review changes before use.

Crabline does not ship a generic OpenClaw gateway command bridge. Supply and
version the command implementations with the manifest that uses them:

```yaml
providers:
  slack-openclaw:
    adapter: script
    platform: slack
    capabilities: [probe, send, roundtrip]
    env:
      - OPENCLAW_URL
      - OPENCLAW_TOKEN
    script:
      commands:
        probe: node ./bridge/probe.mjs
        send: node ./bridge/send.mjs
        waitForInbound: node ./bridge/wait-for-inbound.mjs
```

Each command receives one JSON document on stdin. Every payload contains the
parsed `fixture` plus `provider.config`, `provider.id`, and
`provider.manifestPath`. `send` adds `outbound` with `mode`, `nonce`, normalized
`target`, and `text`; `waitForInbound` adds `wait` with `excludeIds`, `nonce`,
`since`, `threadId`, normalized `target`, and `timeoutMs`. A stateless wait bridge must
exclude messages whose IDs are listed in `excludeIds` while retaining later
messages with the same timestamp. Crabline retains at most 1024 unmatched IDs
per wait. `watch` adds `watch` with optional `since` and normalized `target`.

Non-watch commands must write exactly one JSON value to stdout:

- `probe`: `{ "healthy": boolean, "details"?: string[] }`
- `send`: `{ "accepted": boolean, "messageId": string, "threadId": string }`
- `waitForInbound`: either `{ "timeout": true }` or
  `{ "message": { "author": "assistant" | "system" | "user", "id": string,
  "sentAt": string, "text": string, "threadId": string, "raw"?: unknown } }`

`watch` writes one message object per JSONL line using the same message schema.
Blank lines are ignored. Non-watch stdout plus stderr is limited to 1 MiB.
Watch stderr, each JSONL line, and any unterminated buffered line are each
limited to 1 MiB. Commands inherit the process environment, use the configured
`cwd` and `shell`. Non-watch commands are terminated at their operation timeout;
watch commands are terminated when cancellation fires.

## Local Provider Servers

Server-backed channels currently include Discord, Mattermost, Matrix, Signal,
Slack, Telegram, WhatsApp, and Zalo. Loopback binds retain stable local
credentials for deterministic tests. Non-loopback binds generate fresh provider-shaped
credentials unless the corresponding credential is supplied.
WhatsApp is loopback-only, including when a Node.js test enables TLS. The CLI
and the default server use HTTP and WebSockets without TLS.

Public channel server starters initialize recorder ownership before reporting
readiness, without creating recorder artifacts or invoking `onEvent`.
Server `close()` stops new recorder admissions and drains admitted persistence
before it succeeds. Event observers are not part of this drain, so an observer
may call `close()`; stalled handlers still use the bounded transport shutdown.
Repeated close calls share that shutdown, including failed-transport cleanup and
any pending recorder lock removal.

Commands in this section use the installed-package form. In a source checkout,
replace `crabline` with `pnpm dev`; `pnpm exec crabline` is not available.

`serve` rejects credential values in command-line arguments because argv and
shell history are not secret-safe. Use the `CRABLINE_ADMIN_TOKEN`,
`CRABLINE_ACCESS_TOKEN`, `CRABLINE_BOT_TOKEN`, and
`CRABLINE_SIGNING_SECRET` environment fallbacks, or pass a JSON object through
a file descriptor. Package runners should use stdin:

```bash
pnpm dev --json serve slack --credentials-fd 0 < .crabline/serve-credentials.json
```

The installed CLI can also use an inherited descriptor when its launcher
preserves descriptors above 2:

```bash
crabline --json serve slack --credentials-fd 3 3< .crabline/serve-credentials.json
```

The accepted JSON fields are `adminToken`, `accessToken`, `botToken`, and
`signingSecret`. The input is bounded to 64 KiB, must contain only string
values, and overrides environment fallbacks field by field. Do not pass
descriptors above 2 through package runners such as `pnpm`; use fd 0 instead.
Keep credential files owner-readable or pipe the JSON directly from a secret
manager.

Ready files contain generated provider and admin credentials. Crabline creates
or replaces them with POSIX mode `0600`, but the parent directory still needs
to be private. Exclude ready files from version control and CI artifact
collection, and delete them after use. On non-POSIX or shared filesystems,
verify the effective ACLs before publishing one.

### Google AI Ultra plan fixture (programmatic)

Import `startGooglePlanServer` from `@openclaw/crabline` to exercise Google
plan OAuth and Gemini Interactions on loopback with synthetic credentials.
This standalone package API is not a Google Chat adapter or a `serve` channel,
and it does not own a recorder or produce recorder events. Use the returned
manifest URLs in your test transport and call `server.close()` in teardown.
See the [Google AI Ultra plan mock](../README.md#google-ai-ultra-plan-mock)
for transport setup and the supported text input shapes.

### Feishu (programmatic)

Import `startFeishuServer` from `@openclaw/crabline`. Supply `tls: { key, cert }`
for HTTPS and WSS, and trust the fixture CA in the client before process startup.
The default remains HTTP on `127.0.0.1` with an ephemeral port. Each server has
its own generated `appId`, `appSecret`, `adminToken`, bot identity, tenant token,
WebSocket ticket, retained messages, and receipts. Callers can set the first
four identities through `appId`, `appSecret`, `adminToken`, and `botOpenId`.
Custom `appId` values must use `cli_` followed by exactly 16 hexadecimal
characters, matching the official SDK's connection requirement.
Keep the returned manifest private because it includes application credentials.

The manifest exposes `baseUrl`, `endpoints.apiRoot`, `endpoints.discoveryUrl`,
`endpoints.adminInboundUrl`, and `recorderPath`. Configure the SDK's HTTP origin
to use this server while preserving its native route expansion. Invalid discovery
credentials return HTTP 200 with native code `514`, so the SDK reports a terminal
authentication failure instead of reconnecting. Tenant-token, admin, REST Bearer,
and WebSocket upgrade authentication keep their HTTP error responses. The discovered
WebSocket URL carries a server-specific ticket; the admin token only controls
injection. Post JSON to `endpoints.adminInboundUrl` with the
`X-Crabline-Admin-Token` header:

```json
{
  "messageId": "om_example",
  "eventId": "event-example",
  "chatId": "oc_example",
  "senderId": "ou_example",
  "chatType": "p2p",
  "text": "你好，Crabline",
  "fragments": 3,
  "fragmentOrder": [2, 0, 1]
}
```

`messageId` and `eventId` are optional; omitted values are generated. IDs are
nonempty strings of at most 256 UTF-8 bytes without spaces or control characters.
Message IDs must also round-trip unchanged through native lookup and reply URLs
as one decoded path segment. Dot segments, path separators, query/fragment
delimiters, percent escapes, and unpaired UTF-16 surrogates are rejected before
admission. Custom prefixes, dotted IDs, and Unicode message IDs remain supported.
Other IDs keep the rules above.
Malformed percent encoding in lookup or reply route parameters returns HTTP 400
after Bearer authentication.
`chatType` defaults to `p2p` and also accepts `group`. Fragment options default to
one fragment and natural order. An explicit order must be a full permutation.
Fragments split bytes, so clients must assemble all fragments before UTF-8
decoding. Each event and all its fragments go to one randomly selected connected
client and reserve one outstanding ACK slot. Only that client can acknowledge
the event, echoing the completing fragment's identity and headers.

Each server retains one p2p chat per non-bot peer and one peer per p2p chat.
Successful p2p admission establishes the supplied sender/chat pair; later
`open_id` sends reuse that chat. A successful `open_id` send to an unknown peer
first establishes a deterministic synthetic chat, which later admission must
use. Conflicting peer/chat identities return HTTP 409 without replacing the pair.
Group admissions mark known group chats. Bot-self p2p events leave unknown chats
unbound and preserve an established peer; they cannot change a known group into
a p2p chat. Bot-self `open_id` sends likewise never assign or replace a peer and
reject a synthetic target already known as a group. `chat_id` sends and replies
preserve their target chat but never infer a peer from the bot sender.
Associations commit only with successful message retention; invalid requests
and capacity failures do not reserve them.

Supported native routes cover tenant-token issuance, bot info, WebSocket
discovery and authentication, protobuf ping/pong, `im.message.receive_v1`,
message lookup, and message create/reply for `text`, localized `post`, and static
`interactive` cards with an `elements` array. CardKit entities, streaming cards,
media, webhook delivery, and live-provider behavior are outside this subset.
The ordinary OpenClaw text reply uses a native `post`; text-only qualification
should set `renderMode: "raw"` and `typingIndicator: false` explicitly.

Recorder bodies name separate facts: `inbound.admitted`, `websocket.delivery`,
`sdk.ack`, and `outbound.accepted`. `websocket.delivery` records socket write
completion, independently of the SDK's acknowledgement. Admission does not promise delivery, an ACK
does not promise an outbound reply, and local REST acceptance does not establish
durable acceptance by Feishu. A dispatcher failure produces ACK code 500; an
expired ACK produces `sdk.ack.expired`. Observer errors do not undo committed
native state. Close the client and call `server.close()` to close transports,
clear pending events and ACK timers, and drain recorder persistence.

Default limits are 1,000 retained messages, 16 MiB of retained message/event/association bytes, 100 pending
events, 256 KiB per event/request/frame, 64 fragments, eight sockets, and 100
outstanding ACKs. Each socket write has a 30-second deadline; the event's
30-second ACK deadline starts after all fragment writes complete. An ACK received
before the final write callback still releases its reserved slot. The corresponding `maxMessages`,
`maxStateBytes`, `maxPendingEvents`, `maxEventBytes`, `maxFragments`, `maxSockets`,
`maxOutstandingAcks`, and `ackTimeoutMs` options adjust these synthetic fixture
limits. Capacity errors are explicit; this fixture does not reproduce Feishu's
distributed quotas or retry policy. The CLI catalog and OpenClaw bridge remain
separate from this programmatic starter.

### Discord

```bash
crabline --json serve discord --ready-file .crabline/discord-server.json
```

The ready manifest exposes `applicationId`, both bot identities and tokens,
`endpoints.apiRoot`, `endpoints.gatewayBotUrl`, `endpoints.gatewayUrl`,
`endpoints.voiceEndpoint`, `endpoints.voiceCaCertificate`, fixture guild/text/voice
IDs, `endpoints.adminInboundUrl`, `adminToken`, and `recorderPath`. Trust the
test-only voice CA only in the isolated client process. OpenClaw-specific
endpoint injection and target translation belong to the Crabline OpenClaw
bridge and the OpenClaw Discord plugin; the provider server itself implements
Discord's public protocol subset and contains no OpenClaw behavior.

Post an inbound user message to `endpoints.adminInboundUrl` with the manifest's
admin token:

```json
{
  "channelId": "135000000000000010",
  "guildId": "135000000000000011",
  "senderId": "135000000000000012",
  "senderName": "Alice",
  "content": "hello"
}
```

The control plane creates provider state and emits a normal Discord
`MESSAGE_CREATE` dispatch on an identified Gateway session. `parentChannelId`
turns `channelId` into a public thread channel. Supported client boundaries are
REST v10 bot/application identity, Gateway metadata, guild/channel/member
lookups, DM creation, text message lifecycle and replies, reactions, message-backed
threads and membership, retrievable multipart attachments, typing, application
command registration, voice-state dispatch plus an authenticated TLS WebSocket/UDP
voice handshake, and a v10 JSON Gateway with HELLO, IDENTIFY, READY, heartbeat
acknowledgement, resume, and deterministic shutdown.

Reply payloads include only the immediate `referenced_message`, with current
content, reactions, and attachment access. Earlier replies remain addressable
through `message_reference`, but are not recursively embedded in REST, Gateway,
or admin ingress responses. Deleted parents produce `referenced_message: null`.

Current fidelity limits are one Gateway shard, no transport compression or voice
media encryption/streaming, and no missed-dispatch replay: resume succeeds only
from the retained session's latest sequence. Interaction dispatch, audit logs,
and Discord's distributed permission and bucket-allocation systems remain outside
the supported subset.
The server still returns provider-native authentication, JSON error, and basic
rate-limit headers for its supported routes.
Malformed Gateway upgrade URLs return HTTP 400 and close only that connection.

### Mattermost

Start the server:

```bash
crabline --json serve mattermost --ready-file .crabline/mattermost-server.json
```

Use the manifest's `baseUrl` and `botToken` as OpenClaw's Mattermost endpoint
and credential. Because the server is loopback HTTP, trusted QA configuration
must also set `channels.mattermost.network.dangerouslyAllowPrivateNetwork` to
`true`. The OpenClaw bridge does this automatically.

Malformed WebSocket upgrade URLs return HTTP 400 and close only that connection.

Admin inbound accepts 26-character lowercase alphanumeric Mattermost
`channelId` and `senderId` values, `text`, optional `senderName`, `channelType`,
`rootId`, `channelName`, and `channelDisplayName`; `rootId`, when present, uses
the same strict 26-character format. It emits the message through Mattermost's
native `/api/v4/websocket` channel-scoped `posted` event, including the
configured channel names. Text sends through `POST /api/v4/posts` require a
JSON media type and are written to the manifest's recorder. Fixture and QA
channel/user targets must use provider-native Mattermost IDs rather than local
labels. QA agent delivery currently supports DM and channel targets; thread
targets require the later OpenClaw QA wiring step.

The server itself is provider-shaped and has no OpenClaw runtime dependency. It
implements Mattermost REST error/status behavior plus WebSocket authentication,
`hello`, event sequencing, typing, and post mutation events for the supported
subset. OpenClaw configuration and QA target mapping remain in the separate
OpenClaw bridge.

### Matrix

Start the server:

```bash
crabline --json serve matrix --ready-file .crabline/matrix-server.json
```

Use the manifest's `baseUrl`, `accessToken`, and `botUserId` as OpenClaw's
Matrix homeserver, access token, and user ID. Set encryption to `false` and,
because the server is loopback HTTP, enable
`channels.matrix.network.dangerouslyAllowPrivateNetwork`. The OpenClaw bridge
applies those settings automatically.

Admin inbound accepts native `roomId`, `senderId`, and `text` fields plus
optional `senderName`, `roomName`, `direct`, and `threadId`. `roomName` names a
newly created room, while `direct: true` marks membership as direct and
publishes the room through `m.direct` account data. `threadId` is the raw Matrix
root event ID, such as `$eventid:matrix.org`; Crabline emits it as both the
`m.thread` relation target and `m.in_reply_to` root. The resulting native
`m.room.message` event is delivered through Matrix `/sync`. Outbound room sends
through `PUT /_matrix/client/v3/rooms/:roomId/send/:eventType/:txnId` are
written to the manifest recorder.

Post admin inbound payloads to the manifest's `endpoints.adminInboundUrl` with
its `adminToken` in the `X-Crabline-Admin-Token` header.

The provider server implements the unencrypted Client-Server API subset needed
by the normal Matrix SDK: versions, `whoami`, filters, push rules, joined rooms
and members, room state, `/sync`, room sends, typing, and read receipts. The
`/crabline/matrix/inbound` endpoint is a test control plane and is not part of
the Matrix API. OpenClaw configuration and QA target mapping remain in the
separate OpenClaw bridge.

`GET /_matrix/client/v3/rooms/:roomId/state/:eventType/:stateKey` reads the
same stored state events advertised through `/sync`, including `m.room.create`,
room names, and membership. Missing state events return `M_NOT_FOUND` with HTTP 404.

Local provider servers sit below OpenClaw's normal channel adapters. QA starts
the server, writes the emitted runtime manifest into OpenClaw config/env, and
then OpenClaw talks to the local provider instead of the public provider.
Recorder-to-outbound translation requires the server-owned `accepted: true`
outcome together with the provider's exact send method and path. Rejected
requests and lookalike route suffixes can remain diagnostic recorder entries,
but they are never exposed as successful outbound deliveries.

Use one filesystem name per recorder file. When multiple server processes must
run without one shared writable OS account home or write through hardlinks to
the same recorder inode, set
`CRABLINE_RECORDER_LOCK_DIR` to one absolute writable directory shared by every
writer and pre-create its ownership, group, or ACLs. Hardlinked server-recorder
writes fail closed when this shared lock namespace is absent. The path must be
canonical and contain no symlink components. Use a separate lock directory per
recorder filesystem; lock identities omit device numbers so containers that
mount the same inode under different device IDs still coordinate. Otherwise,
Unix writers use `~/.cache/crabline/locks/server-recorder`.

### Slack

```bash
crabline --json serve slack --ready-file .crabline/slack-server.json
```

Manifest fields:

- `endpoints.apiRoot`: OpenClaw Slack Web API root / `SLACK_API_URL`
- `botToken`: OpenClaw `channels.slack.botToken`
- `signingSecret`: OpenClaw `channels.slack.signingSecret`
- `adminToken`: value for the `X-Crabline-Admin-Token` header on admin ingress
- `endpoints.adminInboundUrl`: authenticated admin ingress for test user messages
- `endpoints.eventsUrl`: local Slack Events API endpoint
- `recorderPath`: JSONL provider traffic recorder

The admin ingress accepts JSON like:

```json
{
  "channel": "C1234567890",
  "threadTs": "1700000000.000100",
  "user": "U1234567890",
  "text": "user nonce-123"
}
```

Admin ingress commits the message to native Slack history. To deliver new messages
to an OpenClaw Gateway, start the public adapter, start the Gateway with the
adapter's channel config and runtime environment, then bind its final address:

```ts
const lifecycle = new AbortController();
if (!adapter.bindGateway) {
  throw new Error("This adapter does not support Gateway callback binding.");
}
await adapter.bindGateway({
  baseUrl: gateway.baseUrl,
  cfg: gateway.cfg,
  signal: lifecycle.signal,
});
```

`startOpenClawCrablineAdapter({ channel: "slack" })` exposes this optional public
binding method. Check that it is present before calling it. The binding uses the
final default account's `webhookPath` and sends signed Slack Events API requests.
The native `startSlackServer` API exposes the corresponding
`setEventsRequestUrl({ url, signal })` method; its startup `eventsRequestUrl` option
continues to work and retains its server-owned lifetime. Only one destination
can own callback delivery. Rebinding the same URL does not transfer lifetime
ownership; a different URL is rejected.
Messages committed before binding are not replayed.

Abort the binding signal before stopping the Gateway, then close the adapter.
Cancellation stops callback work while the native Web API remains available for
Gateway shutdown. Closing the adapter also aborts and drains binding validation
and in-flight callback delivery.

The callback roundtrip fixture uses explicit nonstreaming replies. Default
streaming is a separate diagnostic: a successful `chat.postMessage` roundtrip
does not qualify `chat.update` or native streaming APIs.

Outbound adapter sends are recorded through Slack `chat.postMessage`.
Outbound direct sends may
use native user IDs beginning with `U` or `W`; Crabline opens the corresponding
DM conversation before posting. Admin inbound still requires a conversation ID
beginning with `C`, `D`, or `G` plus a sender user ID beginning with `U` or `W`.

### Signal

```bash
crabline --json serve signal --ready-file .crabline/signal-server.json
```

Manifest fields:

- `endpoints.apiRoot`: `signal-cli daemon --http`-compatible API root
- `account`: mock Signal account served by the daemon
- `adminToken`: value for the `X-Crabline-Admin-Token` header on admin ingress
- `endpoints.adminInboundUrl`: authenticated admin ingress for test user messages
- `endpoints.eventsUrl`: `signal-cli` SSE receive endpoint
- `endpoints.rpcUrl`: `signal-cli` JSON-RPC endpoint
- `recorderPath`: JSONL provider traffic recorder

The admin ingress accepts JSON like:

```json
{
  "groupId": "signal-group-1",
  "sourceName": "Alice",
  "sourceNumber": "+15551234567",
  "text": "user nonce-123"
}
```

Clients consume that message through the `signal-cli` SSE surface; outbound text
sends are recorded through its `send` JSON-RPC method. The local server also
accepts typing, receipt, and reaction RPCs. OpenClaw-specific config and target
mapping live in Crabline's OpenClaw bridge, outside the provider server.

Signal rejects malformed or disallowed `Host` headers with HTTP 400, including
IPv6 zone IDs such as `[::1%lo0]`. The server continues handling later requests.

### Telegram

```bash
crabline --json serve telegram --ready-file .crabline/telegram-server.json
```

Manifest fields:

- `endpoints.apiRoot`: OpenClaw `channels.telegram.apiRoot`
- `botToken`: OpenClaw `channels.telegram.botToken`
- `adminToken`: value for the `X-Crabline-Admin-Token` header on admin ingress
- `endpoints.adminInboundUrl`: authenticated admin ingress for test user messages
- `recorderPath`: JSONL provider traffic recorder

The admin token is generated randomly unless `adminToken` is supplied through
the credential ingress above. Requests may also use
`Authorization: Bearer <token>`.

The admin ingress accepts JSON like:

```json
{
  "chatId": "-1001234567890",
  "messageThreadId": 42,
  "fromId": 100001,
  "text": "user nonce-123"
}
```

OpenClaw consumes that message through Telegram `getUpdates`; outbound adapter
sends are recorded through Telegram `sendMessage` and the media send endpoints
`sendPhoto`, `sendDocument`, `sendVideo`, `sendAudio`, and `sendAnimation`.
Compatible clients may switch to webhook delivery with `setWebhook`, including
an optional `secret_token` that Crabline returns as
`X-Telegram-Bot-Api-Secret-Token`. `deleteWebhook` restores polling. While a
webhook is configured, `getUpdates` returns Telegram's native conflict error
instead of consuming updates. The secret accepts only 1-256 letters, digits,
underscores, or hyphens. Bot API text fields are string-only and limited to
4,096 UTF-16 code units; media captions are string-only and limited to 1,024.
Admin-injected message entities preserve native `url`, `user`, `language`, and
`custom_emoji_id` metadata. Calls addressed to `@username` return a numeric
`Chat.id`, as Telegram does.

Set `replyToMessageId` (or `reply_to_message_id`) on admin ingress to quote a
previously sent or accepted inbound text message in the same chat and thread.
Accepted send events expose the assigned numeric `messageId`; use it to name
the reply target. Quotes include current edited text and only the immediate
message, as required by the [Telegram Message contract](https://core.telegram.org/bots/api#message).
Unknown, invalid, or cross-chat/thread targets return HTTP 400 without consuming
message or update IDs. The OpenClaw bridge forwards its optional `replyToId`
to this field. Message history lasts for the provider-server process.

### WhatsApp

```bash
crabline --json serve whatsapp --ready-file .crabline/whatsapp-server.json
```

Manifest fields:

- `endpoints.apiRoot`: versioned WhatsApp Graph API root
- `endpoints.phoneNumberUrl`: provider-native phone-number resource
- `endpoints.baileysWebSocketUrl`: Baileys-compatible WebSocket URL for
  `waWebSocketUrl`, including the local provider access token query parameter
- `accessToken`: bearer token for local provider requests
- `adminToken`: value for the `X-Crabline-Admin-Token` header on admin ingress
- `selfJid`: canonical local authenticated WhatsApp user JID; legacy `@c.us`
  input is normalized to `@s.whatsapp.net`
- `env.CLOUD_API_ACCESS_TOKEN`: same value as `accessToken`
- `env.CLOUD_API_VERSION`: Graph API version used by the local server
- `env.WA_BASE_URL`: local Graph API origin
- `env.WA_PHONE_NUMBER_ID`: local sender phone-number resource ID
- `endpoints.adminInboundUrl`: authenticated admin ingress for test user
  messages using the WhatsApp Business webhook payload shape
- `endpoints.messagesUrl`: provider-native Cloud API message and status endpoint
- `recorderPath`: JSONL provider traffic recorder for HTTP traffic and Baileys
  WebSocket stanzas. Multi-message webhook deliveries use one versioned batch
  line that Crabline's recorder APIs flatten into individual events.

The CLI and the default server support Baileys 7.0.1. Pass
`endpoints.baileysWebSocketUrl` as `waWebSocketUrl` to that client.

For Baileys clients with `noiseCertificateRoot` support, start the server
in Node.js and pass its socket options together to your local test client.

```js
import { startWhatsAppServer } from "@openclaw/crabline";
import { makeWASocket } from "baileys";

const server = await startWhatsAppServer({ baileysNoiseRoot: "local" });
const socket = makeWASocket({ auth: testAuth, ...server.baileysSocketOptions });
```

Use a synthetic Baileys auth state for `testAuth`. The options pair the
loopback WebSocket URL with this server's public test root. Keep them
together and never use the test root with a real provider. Each server gets
a fresh root. Close the socket with `socket.end(undefined)` and run
`await server.close()` when the test finishes.

For audio with Baileys 7.2.4 or 7.3.1, provide a test certificate valid for
`127.0.0.1` and its key. Use an HTTPS agent that trusts that certificate
for the socket, admin requests and media downloads.

```js
import { Agent } from "node:https";
import { downloadMediaMessage, makeWASocket } from "baileys";
import { startWhatsAppServer } from "@openclaw/crabline";

const agent = new Agent({ ca: cert });
const server = await startWhatsAppServer({ baileysNoiseRoot: "local", tls: { cert, key } });
const socket = makeWASocket({ auth: testAuth, agent, ...server.baileysSocketOptions });
const host = new URL(server.manifest.baseUrl).host;
const downloadAudio = (message) => downloadMediaMessage(message, "buffer", { agent, host });
```

Pass the received message from `messages.upsert` to `downloadAudio`. Always
set `host` from the server handle, including the port. Baileys can otherwise
send the media path to its default service. TLS fixtures include a WhatsApp
`directPath` matching the URL. The default HTTP fixture stays URL-only for
7.0.1. Destroy the agent with `agent.destroy()` during cleanup.

Cloud API-compatible clients can send text messages through
`POST /v25.0/<phone-number-id>/messages` with a bearer token. The local server completes
the Baileys Noise handshake, serves bootstrap/device/prekey queries, and records
encrypted outbound WebSocket stanzas. Direct `msg` and `pkmsg` text sends are
also recorded as normalized accepted-send evidence for the OpenClaw bridge.
Group outbound uses sender-key `skmsg` encryption and is outside this supported
subset, so OpenClaw Crabline outbound targets are direct users only. Group
inbound injection remains supported. The WebSocket endpoint rejects clients
that do not present the access token embedded in the manifest URL. The admin
token is generated randomly unless `adminToken` is supplied through the
credential ingress above.

OpenClaw bridge callers should post injected user messages with the
`providerUrl`, `providerHeaders`, and `providerBody` returned by
`createOpenClawCrablineInbound()`.

The admin ingress accepts JSON like:

```json
{
  "chatJid": "120363001234567890@g.us",
  "senderJid": "15551234567@s.whatsapp.net",
  "text": "user nonce-123"
}
```

For an OpenClaw bridge voice-note fixture, pass exactly one inline audio
attachment. The bridge ignores `text` for that inbound event and sets `ptt` to
`true`:

```json
{
  "attachments": [
    {
      "contentBase64": "T2dnUwACAAAAAAAAAAB...",
      "id": "voice-note-1",
      "kind": "audio",
      "mimeType": "audio/ogg; codecs=opus"
    }
  ],
  "conversation": {
    "id": "15551234567@s.whatsapp.net",
    "kind": "direct"
  },
  "senderId": "15551234567@s.whatsapp.net",
  "text": ""
}
```

The bridge rejects multiple attachments, non-audio attachments, and audio
without inline `contentBase64`. It posts the corresponding provider control
payload to `endpoints.adminInboundUrl`:

```json
{
  "audio": {
    "contentBase64": "T2dnUwACAAAAAAAAAAB...",
    "mimeType": "audio/ogg; codecs=opus",
    "ptt": true
  },
  "chatJid": "15551234567@s.whatsapp.net",
  "senderJid": "15551234567@s.whatsapp.net"
}
```

`audio.contentBase64` must be a non-empty canonical base64 string, `mimeType`
must start with `audio/`, and optional `ptt` must be a boolean. The request must
contain exactly one of `text` or `audio` and remains subject to the server's 1
MiB request-body limit. Accepted audio is exposed to Baileys as a native
encrypted `audioMessage` download. The server retains at most 1,000 active
media fixtures and 16 MiB of encrypted media in total. A fixture expires after
five minutes or no later than 30 seconds after its first successful download;
later downloads cannot extend either deadline. Capacity exhaustion returns
HTTP 503 without evicting an accepted, unexpired fixture. Every media URL
includes an independent 256-bit capability; a missing or altered capability
returns HTTP 404.

Outbound text sends and composing presence are recorded through the local
provider server's messages and presence endpoints.

### Zalo Server

Start the server:

```bash
crabline --json serve zalo --ready-file .crabline/zalo-server.json
```

Set trusted `ZALO_API_URL` to `endpoints.apiRoot` and configure the emitted
`botToken` as `channels.zalo.botToken` or `ZALO_BOT_TOKEN`. The OpenClaw bridge
does this mapping without adding provider-server-specific behavior to the Zalo
adapter.

For admin ingress, POST to the manifest's `endpoints.adminInboundUrl`
(`/crabline/zalo/inbound`) and send the manifest's `adminToken` in
`X-Crabline-Admin-Token`. `Authorization: Bearer <adminToken>` is also accepted.

The server accepts the provider-native `/bot<TOKEN>/<METHOD>` API shape over
GET or POST. It implements bot identity, single-update long polling, text and
photo sends, chat actions, and webhook lifecycle calls. A configured webhook
receives the native Zalo `{ event_name, message }` update directly with
`X-Bot-Api-Secret-Token`;
otherwise injected messages are returned by `getUpdates`. Provider errors use
Zalo's `{ ok, error_code, description }` shape.

Programmatic `startZaloServer()` callers can tune the retained polling queue
with `maxPendingInboundEvents` and `maxPendingInboundBytes`; the byte limit
defaults to 64 MiB and remains reserved until the polling response commits.

`setWebhook` requires HTTPS, matching Zalo's public API. A loopback-bound
Crabline server also accepts a loopback HTTP URL for independent local client
tests. Non-loopback binds reject webhook destinations that resolve to private,
loopback, or link-local addresses.

The authenticated admin ingress is only a test control plane. Post a message
such as:

```json
{
  "chatId": "group-1",
  "chatType": "GROUP",
  "senderId": "user-1",
  "senderName": "Alice",
  "text": "user nonce-123"
}
```

Crabline translates that state change into the normal Zalo polling or webhook
transport. Outbound `sendMessage` and `sendPhoto` calls are written to the
manifest's `recorderPath` with the bot token redacted.

## Webhook Payload

For a Telegram DM, post a native update such as
`{"message":{"message_id":1,"chat":{"id":100000001},"text":"hello"}}`.
A positive numeric `threadId` alone denotes a topic and requires a `channelId`.

Mock webhooks accept provider-native event payloads where Crabline has a built-in
adapter for the channel. They also accept this simple JSON shape with native
thread ids:

```json
{
  "id": "inbound-1",
  "threadId": "C1234567890",
  "text": "reply nonce-123",
  "author": "assistant"
}
```

The nested form is also accepted:

```json
{
  "message": {
    "id": "inbound-1",
    "threadId": "C1234567890",
    "text": "reply nonce-123"
  }
}
```

Missing `threadId` or `text` returns `400`. Non-JSON requests return `415`.

## Target IDs

Targets use native channel identifiers. Crabline does not add local prefixes such
as `telegram:`, `discord:`, or `slack:`.

- Slack conversations: `C1234567890`, `G1234567890`, or `D1234567890`
- Slack direct sends may also target user IDs such as `U1234567890` or
  `W1234567890`
- Slack threads: `1700000000.000100`
- Telegram chats: `-1001234567890` or `@channelusername`
- Telegram topics: `42`
- Telegram username targets require `@`, contain 5-32 letters, digits, or
  underscores, and normalize to lowercase. Numeric chat IDs must be nonzero and
  have an absolute value no greater than `2^52 - 1`.
- Built-in WhatsApp Cloud API users: digits-only `wa_id` values such as
  `15551234567`
- Built-in WhatsApp Cloud API fixtures do not support `threadId` targets.
- OpenClaw WhatsApp bridge users: `15551234567@s.whatsapp.net`
  (legacy `15551234567@c.us` inputs are accepted and canonicalized)
- OpenClaw WhatsApp bridge groups: `120363001234567890@g.us`
- Discord channels and threads: Discord snowflake ids such as
  `123456789012345678`
- Google Chat spaces: `spaces/AAAABbbbCCC`
- Google Chat threads: `spaces/AAAABbbbCCC/threads/BBBBccccDDD`
- iMessage recipients: E.164 phone numbers such as `+15551234567`, email
  addresses such as `user@example.com`, or chat GUIDs such as
  `iMessage;-;chat-guid` and `SMS;+;chat-guid`
- Matrix rooms: scoped ids such as `!abcdef:matrix.org` or Matrix v12
  domainless room ids
- Matrix threads: raw root event ids such as `$eventid:matrix.org`
- Mattermost channels, users, and root posts: exactly 26 lowercase alphanumeric
  characters, such as `abcdefghijklmnopqrstuvwx12`
- Microsoft Teams: non-empty opaque Bot Connector `conversation.id` values such
  as `a:opaque-conversation-id` or `19:conversation@thread.v2`
- Zalo users, OAs, and chats: provider-native non-whitespace string ids such as
  `user-1` or `group-1`

OpenClaw bridge QA targets reserve the exact forms `dm:<id>`, `group:<id>`,
`channel:<id>`, and `thread:<id>/<thread-id>`. Reserved forms require non-blank
components, and inbound thread IDs are trimmed before the matching QA target is
emitted. Numeric Telegram DM IDs must be positive; group, channel, and thread
chat IDs must be negative. Zero is invalid for every Telegram target kind.

Scoped Matrix room, event, and historical user IDs must contain well-formed
Unicode. Unpaired UTF-16 surrogates are rejected; valid astral characters are
preserved.

## Smoke CI Guidance

For deterministic CI, use the Crabline channel driver:

```yaml
profile: smoke-ci
channelDriver: crabline
```

The scenario channel should remain the real channel contract:

```yaml
execution:
  channel: telegram
```

That means "run Telegram-shaped behavior through the mock Telegram backend."
It does not mean "connect to live Telegram."

Crabline provider-readiness runs claim their output directory exclusively across
processes. `runOpenClawCrablineProviderReadiness` probes the selected local
provider API; it does not claim that OpenClaw started or completed a channel
roundtrip. Real OpenClaw channel proof comes from QA scenarios that launch the
gateway and run its normal channel adapter against the local provider.

Crabline stages the manifest, capability report, and provider-readiness report
inside one owner-only generation directory under the
`.crabline-channel-driver-artifacts/` store name, atomically installs the complete
directory, and then atomically switches the single `current.json` pointer.
Readers therefore see either the prior complete generation or the next complete
generation, never per-file mixtures. Setup, probe, cleanup, staging, or
ownership failures leave the prior pointer unchanged. A successful probe must
also produce at least one valid JSONL recorder evidence record before
publication. Crash-leftover staging
directories and installed-but-uncommitted generations remain owner-only.
Publication rollback removes them when possible, and the next lock-owning
publisher prunes any leftovers before staging a new generation. Post-commit
cleanup retains only the current and previous pointer generations.

POSIX generation directories use mode `0700` and files use mode `0600`. On macOS,
private directories must be ACL-free. Ancestors may retain fully understood,
deny-only ACLs that do not propagate to children, including entries marked as
inherited. Allowing, mixed, propagating, or unverifiable ancestor ACLs abort
publication. Crabline never removes external ancestor ACLs; their denials can
still cause filesystem operations to fail. Windows
hosts require `powershell.exe` with `Set-Acl`; Crabline resolves it from the
absolute local `SystemRoot` and applies a protected, inheritable DACL containing
only the current user SID to an empty generation directory before creating
sensitive files. Directory and file identities are verified throughout
publication. If `SystemRoot`, the ACL tooling, or identity verification is
unavailable, publication aborts without switching the pointer. Readiness results
contain `capabilityReport` and `providerReadiness` payloads while their manifest,
capability, and provider-readiness paths identify the authoritative immutable
generation.

Lock owners use one versioned format containing the PID, process-start identity,
and token-specific lease. Both the acquisition reservation and owner claim renew
their 10-minute leases while the readiness run remains active, so a live run
retains exclusive ownership beyond the initial lease. A heartbeat failure or
lost ownership aborts publication before the generation is committed. Recovery
first atomically moves a stale reservation into a uniquely named recovery claim,
then revalidates its token-specific lease before deletion; a renewal that wins
the rename race is restored rather than reclaimed. The lease also bounds stale
locks when an unrelated live process has inherited the abandoned PID. Malformed
or unversioned owner records fail closed and are not migrated or recovered.

For release or live verification, use OpenClaw's live driver:

```yaml
profile: release
channelDriver: live
```

If a live driver does not support a requested channel, the QA run should report
unsupported coverage. Crabline should not be used as a substitute for live
transport coverage.
