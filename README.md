# crabline

![Crabline deterministic messaging-channel QA](assets/crabline-banner.svg)

Crabline tests messaging integrations locally without an OpenClaw dependency.

- For a fixture test, run `probe`, `send`, `roundtrip`, `agent`, or `watch` against a [built-in mock](#built-in-mock-channels) or a script bridge. Use `run` for a suite.
- To test a real client, [start a local provider server](#local-provider-servers) and point the client at its API. The client uses its normal protocol.
- To test model requests, start the [Google AI Ultra plan mock](#google-ai-ultra-plan-mock) from Node.js.

Use `--json` for automation and `doctor` to check configuration. Live coverage still requires the real provider and credentials.

## Install

Use Node.js 22.13 or newer and the pnpm version pinned in `package.json`.

```bash
pnpm install --frozen-lockfile
```

Dependency updates observe a seven-day release-age policy. Runtime dependency
minimums must remain compatible with consumers using the same cooldown.
Dependabot applies the same cooldown to version updates, preserving the
TypeScript exceptions in `pnpm-workspace.yaml`. Node declarations stay on
Node 22 while that runtime remains supported.
The project retains pnpm 11 so its single-document lockfile remains readable
by GitHub dependency graph and Dependabot tooling.

The install builds the CLI. To list the example fixtures and run a local roundtrip:

```bash
pnpm dev fixtures --config fixtures/examples/crabline.example.yaml
pnpm dev roundtrip telegram-dm --config fixtures/examples/crabline.example.yaml
```

The source checkout does not link its own `crabline` bin into
`node_modules/.bin`, so use `pnpm dev` there rather than
`pnpm exec crabline`. An installed package exposes the `crabline` command used
in the examples below.

Run `crabline --version` (or `crabline -V`) to print the installed package
version. In a source checkout, use `pnpm dev --version`.

Node.js consumers can bundle the package with its dependencies, including under
pnpm's isolated linker. WhatsApp's crypto dependency uses static imports so it
remains available when the bundle runs outside the original installation.

### Google AI Ultra plan mock

The model mock is a standalone package API, not a Google Chat adapter, a
`serve` channel, or live coverage. From a Crabline checkout:

```bash
node --input-type=module <<'JS'
import { startGooglePlanServer } from "./dist/src/index.js";
const server = await startGooglePlanServer({ tokenAudience: "google" });
console.log(JSON.stringify(server.manifest));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => { void server.close(); });
}
JS
```

For a local tarball, use `pnpm pack` in this checkout and install the resulting
archive in the test project. Import `startGooglePlanServer` from
`@openclaw/crabline` there and call `server.close()` in teardown.

Point the test client at the manifest's `authorizeUrl`, `tokenUrl`, and
`interactionsUrl`. The server binds only to `127.0.0.1` and never contacts
Google. Use only synthetic test credentials. The authorization endpoint
immediately redirects to the client's HTTP loopback callback with a one-use
PKCE code and the original OAuth state. The ID token contains a synthetic
identity and is not signed by Google; the mock does not serve discovery or
JWKS. This is not a substitute for testing real Google consent or entitlements.

Token requests use signed P-256 DPoP proofs. For direct clients, omit
`tokenAudience` so proof `htu` is the returned local `tokenUrl`. For
clients that sign the canonical Google token URI, select `tokenAudience: "google"`
and have the **test transport** remap the exact production requests to these
loopback URLs. This option changes only the expected proof audience; it does
not enable outbound traffic. A refresh without the current nonce returns OAuth error
`use_dpop_nonce` with a `DPoP-Nonce` header; retry with the same key, the
received nonce, and a fresh `jti`. Successful refreshes issue a new Bearer
access token and nonce without rotating the refresh token. Model turns use
Bearer authentication (not DPoP) at
`POST /v1beta/interactions:createPerUserQuota`; other Gemini routes are not
served. Set `responseText` for a deterministic text response or
`interactionStatus: "quota-exhausted"` for a Google-shaped monthly-quota HTTP 429.

The text-only fixture accepts `input` as a string, a single text object
(`{ "type": "text", "text": "…" }`), a nonempty list of those objects, or a
nonempty list of transcript steps. Both `user_input` and `model_output` steps
require a nonempty `content` list of text objects. A `thought` step accepts a
nonempty opaque `signature` string, a nonempty `summary` list of text objects,
or both. A signed thought can also have an empty summary. Do not mix content
objects and steps in the same top-level list. Tools and multimodal inputs are
not supported. JSON responses and SSE interaction objects include RFC 3339
`created` and `updated` timestamps.

## Quality Gate

```bash
pnpm verify
```

That enforces formatting, typecheck, type-aware lint, and Vitest coverage.
CI runs the full gate on Node 22 and the runtime tests on Node 24. Workflow
validation uses Go 1.26 or newer, with Go 1.27.5 pinned in `tools/go.mod`.

The Release workflow supports a manual `dry_run: true` on `main`. Set
`tag_name` to the current package version with a `v` prefix (for example,
`v0.1.29`). This verifies and packs the selected commit, checks its version and
changelog, and uploads the package artifact without publishing to npm or
creating a GitHub release. Normal releases require an existing matching stable, SSH-signed annotated tag
authorized by `.github/release-allowed-signers`. The workflow verifies the tag
and freezes its object and commit before building, then checks both again before
npm and GitHub publication. Replacing a tag at the same commit is rejected.

## Config

Config file search order:

1. `--config <path>`
2. `./crabline.yaml`
3. `./crabline.yml`
4. `./crabline.json`

Top-level shape:

```yaml
configVersion: 1
userName: crabline
providers:
  telegram:
    adapter: telegram
    telegram:
      recorder:
        path: ./.crabline/recorders/telegram.jsonl
      webhook:
        host: 127.0.0.1
        port: 8790
        path: /telegram/webhook
fixtures:
  - id: telegram-dm
    provider: telegram
    mode: roundtrip
    target:
      id: "100000001"
      behavior: agent
```

Provider ids are local profile names. Fixtures reference them through
`provider`. Built-in adapters infer their platform from `adapter`; `platform` is
required only for `adapter: script`.

Most built-in provider credentials are optional mock metadata. The WhatsApp
webhook requires `appSecret` and `verifyToken` because every verification or
delivery request is authenticated. `doctor` checks explicit `env` declarations,
script command availability, and config shape without requiring live platform
credentials.

When configured, Discord `publicKey`, Feishu `encryptKey`, Google Chat endpoint
or Pub/Sub identity settings, Microsoft Teams `appId`, Slack `signingSecret`,
Telegram `secretToken`, and Zalo `webhookSecret` enforce provider-native
webhook authentication. Feishu `verificationToken` remains an additional or
loopback-only callback check. Microsoft Teams also requires `appId` for
non-loopback or explicitly public webhook endpoints.
Authenticated external webhook ingress must advertise an HTTPS `publicUrl`;
plain HTTP is limited to loopback-local testing.
Feishu text callbacks require valid JSON-encoded `message.content`; malformed
content is rejected.

## Built-In Mock Channels

The built-in providers are:

- `discord`
- `feishu`
- `googlechat`
- `imessage`
- `loopback`
- `matrix`
- `mattermost`
- `msteams`
- `slack`
- `telegram`
- `whatsapp`
- `zalo`

The `script` adapter can bridge any OpenClaw channel represented by the
configured `platform` enum by running local commands for `probe`, `send`,
`waitForInbound`, or `watch`.

Treat manifests that configure `adapter: script` as executable, trusted code:
Crabline runs their declared commands with the configured environment. Load
them only from sources you trust and review changes before use.

## Local Provider Servers

Start a provider on a loopback port and use the ready file to configure the client.
In a source checkout, replace `crabline` with `pnpm dev`.

```bash
crabline --json serve telegram --ready-file .crabline/telegram-server.json
```

Keep the server running during the test. Send synthetic user messages to
`endpoints.adminInboundUrl` with the manifest's `adminToken` in the
`X-Crabline-Admin-Token` header. Use the provider's normal transport to receive
them. Stop the server with SIGINT or SIGTERM. Crabline removes its ready file
before closing the server and holds the lease until shutdown completes.
For a startup check, `--once` prints the manifest and immediately shuts down.

| Provider setup                                 | Client transport                          |
| ---------------------------------------------- | ----------------------------------------- |
| [Discord](docs/channel-setup.md#discord)       | REST v10, Gateway, and voice negotiation  |
| [Mattermost](docs/channel-setup.md#mattermost) | REST and WebSocket events                 |
| [Matrix](docs/channel-setup.md#matrix)         | Unencrypted Client-Server API and `/sync` |
| [Signal](docs/channel-setup.md#signal)         | `signal-cli` JSON-RPC and SSE             |
| [Slack](docs/channel-setup.md#slack)           | Web API and Events API                    |
| [Telegram](docs/channel-setup.md#telegram)     | Bot API polling and webhooks              |
| [WhatsApp](docs/channel-setup.md#whatsapp)     | Cloud API and Baileys WebSocket           |
| [Zalo](docs/channel-setup.md#zalo-server)      | Bot API polling and webhooks              |

[Feishu](docs/channel-setup.md#feishu-programmatic) is available through
`startFeishuServer` in Node.js. It has no `serve` command.

### Credentials and readiness

Keep the JSON manifest private. Both `--json` and `--show-secrets` print
credentials to stdout. Use the default text output for shared logs.

`serve` never accepts credential values in command-line arguments. Set
`CRABLINE_ACCESS_TOKEN`, `CRABLINE_ADMIN_TOKEN`, `CRABLINE_BOT_TOKEN`, or
`CRABLINE_SIGNING_SECRET`, or pass a bounded JSON object through a file
descriptor. Package runners should use stdin:

```bash
pnpm dev --json serve slack --credentials-fd 0 < .crabline/serve-credentials.json
```

The installed CLI can also use an inherited descriptor when its launcher
preserves descriptors above 2:

```bash
crabline --json serve slack --credentials-fd 3 3< .crabline/serve-credentials.json
```

The JSON fields are `accessToken`, `adminToken`, `botToken`, and
`signingSecret`. File-descriptor values override environment fallbacks. Do not
pass descriptors above 2 through package runners such as `pnpm`; use fd 0
instead. Keep credential files owner-readable or pipe the JSON directly from a
secret manager.

Ready files contain generated provider and admin credentials. Crabline creates
or replaces them with POSIX mode `0600`, but the parent directory still needs
to be private. Exclude ready files from version control and CI artifact
collection, and delete them after use. On non-POSIX or shared filesystems,
verify the effective ACLs before publishing one.

Library callers can pass `onEvent` to `startCrablineServer`, an individual
provider server, or `startOpenClawCrablineAdapter`. Crabline awaits the callback
after appending each API/admin event to `recorderPath`, so callers can react in
process while retaining the JSONL artifact as durable evidence.

Provider servers initialize recorder ownership before reporting readiness,
without creating recorder files or emitting synthetic events. Closing a server
stops new recorder admissions and waits for admitted persistence to finish.
Shutdown does not wait for event observers, which may themselves call `close()`.
Baileys recorder rejections remain handled when shutdown interrupts compressed
frame decoding and an event observer subsequently fails.
Concurrent and repeated close calls share the same shutdown. All transports are
closed even if one fails, and the persistence drain includes asynchronous cleanup
after a failed recorder lock acquisition.

Discord and Mattermost reject malformed WebSocket upgrade URLs with HTTP 400
and close the connection while continuing to serve other clients.

Recorder files should normally have one filesystem name. If multiple processes
cannot share the same OS account home, the home is read-only, or they write
through hardlinks to the same recorder inode, set
`CRABLINE_RECORDER_LOCK_DIR` to the same absolute writable directory for every
writer. Pre-create that directory with the ownership, group, or ACLs required
by those writers. Crabline refuses hardlinked server-recorder writes without
this shared lock namespace. The configured path must be canonical and contain
no symlink components. Scope each lock directory to one recorder filesystem;
lock identities omit device numbers so containers that mount the same inode
under different device IDs still coordinate. Otherwise, Unix writers coordinate
through the OS account's `~/.cache/crabline/locks/server-recorder` namespace.

## Target IDs

Built-in providers accept native channel identifiers. Crabline does not add
`telegram:`, `discord:`, `slack:`, or other local prefixes.

```yaml
target:
  id: "C1234567890"
```

Thread targets use the platform's native thread identifier:

```yaml
target:
  id: "C1234567890"
  channelId: "C1234567890"
  threadId: "1700000000.000100"
```

Examples:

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
- iMessage recipients: E.164 phone numbers such as `+15551234567`, email
  addresses such as `user@example.com`, or chat GUIDs such as
  `iMessage;-;chat-guid` and `SMS;+;chat-guid`
- Matrix rooms: scoped IDs such as `!abcdef:matrix.org` or Matrix v12
  domainless room IDs; thread IDs are raw root event IDs such as
  `$eventid:matrix.org`
- Mattermost channels, users, and root posts: exactly 26 lowercase alphanumeric
  characters, such as `abcdefghijklmnopqrstuvwx12`
- Microsoft Teams: non-empty opaque Bot Connector `conversation.id` values such
  as `a:opaque-conversation-id` or `19:conversation@thread.v2`
- Zalo users, OAs, and chats: non-whitespace provider IDs such as `user-1` or
  `group-1`

Scoped Matrix room, event, and historical user IDs must contain well-formed
Unicode. Unpaired UTF-16 surrogates are rejected; valid astral characters are
preserved.

## Webhooks

Each built-in mock starts a local webhook during `probe`, `waitForInbound`,
or `watch`. Webhook requests can use the provider's native event shape, or this
simple JSON shape with native thread ids:

```json
{
  "id": "slack-inbound-1",
  "threadId": "C1234567890",
  "text": "reply nonce-123",
  "author": "assistant"
}
```

Nested message payloads are also accepted:

```json
{
  "message": {
    "id": "slack-inbound-1",
    "threadId": "C1234567890",
    "text": "reply nonce-123"
  }
}
```

Malformed webhooks return `400`, and non-JSON requests return `415`.
Configured webhook paths must be canonical URL pathnames without normalization,
query, or fragment ambiguity.

## Evidence Flow

`send` records an outbound user event in the provider recorder. For `roundtrip`
and `agent` modes, the local mock also records a deterministic assistant reply:

```text
[telegram mock] hello nonce-123
```

`waitForInbound` reads the recorder until it finds a matching non-user event.
`watch` streams matching recorder events. This gives CI channel coverage without
live service latency, external credentials, webhooks exposed to the internet, or
provider SDK state.

Recorder files remain JSONL. Individual events use one object per line; an
accepted multi-message webhook is committed as one versioned batch object so
readers never observe a partial batch. Crabline's recorder APIs flatten those
batch objects back into their individual events.

## More Setup Detail

See [Channel Setup](docs/channel-setup.md) for the provider matrix, webhook
paths, and OpenClaw live-vs-mock guidance.
