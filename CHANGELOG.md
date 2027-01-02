# Changelog

## Unreleased

- Run WhatsApp client tests with Baileys 7.3.1, including HTTPS audio downloads. Keep Baileys 7.0.1 coverage for the default HTTP server.

- Close pending TLS handshakes when the WhatsApp or Feishu test server reaches its shutdown deadline.

- Support opt-in HTTPS and secure WebSockets for local WhatsApp audio tests. Baileys can download encrypted audio from the test server's own host and port.

- Let local WhatsApp tests opt in to a per-server Noise root for Baileys clients that verify the server key. The CLI and existing 7.0.1 fixtures keep their current behavior.

## 0.2.6 - 2026-12-22

**Highlights:** Crabline rejects blank targets and stops the suite before the first message if any fixture ID is blank or unknown. #420

- Reject blank CLI and fixture scopes, including server and recorder paths. Validate every requested fixture ID before a suite can send its first message.
- Update the Matrix test client, Vite and glob, and remove a redundant Go setup input from CI.
- Update the development linter to Oxlint 1.98.0. Thanks @dependabot.
- Refresh the Feishu test SDK, formatter and CodeQL actions. Thanks @vincentkoc and @dependabot for the tooling updates in #417, #419 and #415.

## 0.2.5 - 2026-12-21

**Highlights:** WhatsApp session diagnostics now omit key material. Signal and Telegram queues and loopback history queries are faster, and the test toolchain includes a Vite security fix.

- Update the WhatsApp test server to libsignal 6.0.1 so its session diagnostics omit key material.
- Speed up queuing Signal events when clients are offline or catching up.
- Avoid re-sorting the local Telegram server’s pending updates after every incoming message.
- Speed up paging and recent-message queries in long loopback chat histories.
- Update the Vite test toolchain to 8.3.7 to address GHSA-p4f5-76q4-ffq7.
- Refresh the test toolchain again with Vite 8.4.2 and stable Baileys 7.0.1, and update WebSocket, RE2, and build dependencies. Thanks @dependabot! #394 #401 #406

Thanks @vincentkoc for the security and performance fixes in #399, #400, #402, #403, and #404.

## 0.2.4 - 2026-12-14

**Highlights:** Test Google AI Ultra plan OAuth and Gemini turns locally, and decode Feishu frames when Node disallows runtime code generation.

- Add a local Google AI Ultra plan OAuth and Gemini mock for deterministic tests. Thanks @RomneyDa! #391
- Accept native Gemini Interactions text content and transcript inputs, reject malformed arrays, and include timestamps in Interaction responses. Thanks @RomneyDa! #392
- Decode Feishu frames when Node blocks runtime code generation. Thanks @daniel-lxs! #388
- Patch the protobuf generator's glob dependency and refresh WebSocket, Node 22 declarations, Matrix test coverage, lint/build tooling, and CodeQL within the seven-day cooldown. Thanks @dependabot! #389

## 0.2.3 - 2026-12-05

**Highlights:** Preserve Telegram reply context across sent, edited, and inbound messages; refresh runtime dependencies and development tooling while retaining Node 22 support.

- Preserve Telegram reply context for sent, edited and inbound messages; record assigned send IDs and forward bridge reply IDs, rejecting missing or cross-chat/thread targets without consuming IDs. Thanks @amittell! #377
- Refresh WebSocket, RE2, Matrix, lint and build dependencies within the seven-day cooldown, and use Go 1.27.4 for workflow tooling while retaining Node 22 support. Thanks @dependabot!
- Refresh Feishu client test coverage, formatter/lint/build dependencies, and pinned CI actions within the seven-day cooldown while retaining Node 22 support and security overrides. Thanks @dependabot!

## 0.2.2 - 2026-11-15

**Highlights:** Refresh CLI, WebSocket, YAML, validation, and RE2 runtime dependencies while retaining Node 22 support.

- Refresh Matrix client test coverage to SDK 45, RE2, CLI and test tooling, Go workflow-tool dependencies, and CI actions within the seven-day dependency cooldown while retaining Node 22 support. Thanks @dependabot! #369 #370 #371

## 0.2.1 - 2026-11-05

**Highlights:** Patch follow-redirects credential forwarding and require authorized, immutable SSH-signed release tags.

- Patch follow-redirects credential forwarding and refresh RE2, formatting/build tooling, and CodeQL within the seven-day dependency cooldown. Thanks @dependabot! #361 #362 #363

- Require authorized SSH-signed annotated release tags and reject tag replacements before npm and GitHub publication, including replacements at the same commit.

- Keep full weekly CodeQL analysis without duplicate main-push scans, isolate scheduled and manual runs, and scan PRs that change checkout attributes.

- Refresh RE2, Matrix and Feishu client test SDKs, formatting/build tooling, and CodeQL while preserving Node 22 support and the seven-day dependency cooldown. Thanks @dependabot! #356 #357 #358 #359

## 0.2.0 - 2026-10-23

**Highlights:** Inspect the installed CLI version with `--version` or `-V`; refreshed dependencies and Go workflow tooling include the GO-2026-6809 crypto/x509 security fix.

- Add `--version` (`-V`) to print the CLI's package version without loading a config file.
- Refresh Zod, Vitest, lint tooling, and transitive dependencies within the seven-day cooldown while preserving declared dependency minimums and Node 22 support.
- Pin workflow validation explicitly to Go 1.27.3 so setup-go cannot select the older language minimum.
- Build Go workflow tools with Go 1.27.3 to include the GO-2026-6809 crypto/x509 security fix while retaining the Go 1.26 minimum.
- Publish the complete versioned changelog in GitHub releases alongside npm download and integrity details.

## 0.1.31 - 2026-10-20

**Highlights:** Updated protobufjs and Zod bring parsing fixes while preserving Node 22 support.

- Refresh protobufjs and Zod parsing fixes, the Feishu client test SDK, Vitest, type-aware lint tooling, and GitHub Actions while preserving the seven-day dependency cooldown and Node 22 support. Thanks @dependabot! #346 #347 #348

## 0.1.30 - 2026-10-16

**Highlights:** Signal rejects IPv6 zone IDs in Host headers without crashing; dependency security fixes patch Sharp/librsvg, music-metadata, and source-map-js.

- Reject Signal Host headers containing IPv6 zone IDs with HTTP 400 instead of crashing the server; preserve subsequent health checks. Thanks @SebTardif! #336
- Refresh ws, Vitest, lint/format tooling, Rolldown, and CodeQL, and update sharp to address its librsvg vulnerability, while preserving the seven-day dependency cooldown and Node 22 support. Thanks @dependabot! #337 #338 #339
- Pin patched music-metadata and source-map-js dependencies, and refresh pnpm 11, Rolldown, Vite, PostCSS, Go workflow tooling, and eligible transitive dependencies while preserving the seven-day cooldown and consumer runtime minimums. Build workflow tools with Go 1.27.2 while retaining the Go 1.26 minimum.
- Update pnpm to 11.27.1, Rolldown to 1.2.10, Vite to 8.3.0, and the Go workflow validator's doublestar dependency while preserving the seven-day dependency cooldown and Node 22 runtime floor.
- Add a Release workflow dry run that verifies and packs the current commit without publishing or creating a release.
- Use one shared autoreview installation from `openclaw/agent-skills`; repository entrypoints now receive upstream fixes without copied helpers or test suites.

## 0.1.29 - 2026-10-01

**Highlights:** Slack QA can bind signed future Gateway callbacks through the public adapter without replaying stored history, while one destination retains callback lifecycle ownership.

- Refresh Node 22 declarations, Matrix client test coverage, lint/format tooling, Rolldown, tsx, and CodeQL under the seven-day dependency cooldown. Thanks @dependabot! #329 #330 #331

- Add public Slack Gateway callback binding for signed future events without replaying history. One destination retains ownership; abort stops callback work and server close waits for validation and delivery to drain.

## 0.1.28 - 2026-09-22

**Highlights:** Signal local servers now reject malformed HTTP request targets without crashing, keeping subsequent QA requests available.

- Reject malformed Signal HTTP request targets with HTTP 400 instead of crashing the provider server. Thanks @SebTardif! #323

## 0.1.27 - 2026-09-16

**Highlights:** Matrix version discovery now records explicit accepted evidence, allowing OpenClaw QA readiness snapshots to validate mixed recorder output without weakening the shared evidence contract.

- Record successful Matrix `/_matrix/client/versions` discovery requests with `accepted: true` in provider recorder events.

## 0.1.26 - 2026-09-16

**Highlights:** OpenClaw QA readiness publication now accepts mixed provider API and admin-ingress recorder evidence while continuing to require a successful provider API probe.

- Keep Discord reply history readable by expanding only the immediate referenced message in REST responses, Gateway events, and admin ingress results.
- Accept canonical admin-ingress recorder entries without an `accepted` field when publishing OpenClaw readiness artifacts; an accepted provider API probe remains mandatory.

## 0.1.25 - 2026-09-15

**Highlights:** OpenClaw QA can publish channel readiness evidence from the same running Crabline adapter used by the scenario, without starting a second provider server.

- Add an OpenClaw readiness helper for caller-owned adapters and recorder snapshots, preserving adapter lifecycle ownership while requiring accepted provider-native traffic as evidence.
- Reject malformed Discord and Mattermost WebSocket upgrade URLs with HTTP 400 instead of terminating the provider server.

## 0.1.24 - 2026-09-14

**Highlights:** Discord-compatible clients can exercise the full local QA contract, including messages, reactions, threads, attachments, commands, and voice, without live credentials.

- Expand the Discord local provider contract for full OpenClaw QA coverage with driver identity,
  message edits/deletes, reactions, threads, attachments, fixture channels, voice state, and a
  recorded local TLS WebSocket/UDP voice handshake.

## 0.1.23 - 2026-09-13

**Highlights:** A standalone native Feishu server for testing compatible clients without live credentials (thanks @vincentkoc), native Matrix state-event queries that return stored state, and rejection of malformed Unicode IDs.

- Add a standalone native Feishu server with optional TLS, SDK-compatible protobuf WebSocket events and acknowledgements, bounded admin ingress, and text, post, and static-card REST messages, so compatible clients can be tested without live credentials. Thanks @vincentkoc! #306
- Harden the Feishu server: preserve p2p peer/chat identity across admission, sends, and replies; reject malformed message routes, message IDs, app IDs, and WebSocket upgrade targets with HTTP 400; report discovery code 514 for invalid credentials; and start event ACK deadlines only after all fragment writes complete. #306
- Return stored Matrix state through native state-event queries, including creation events advertised by sync, instead of rejecting valid state types.
- Reject malformed Unicode in scoped Matrix room, event, and historical user IDs while preserving valid astral characters across fixtures, provider APIs, and OpenClaw bridges.
- Refresh protobufjs, Matrix crypto WASM, retry and source-map dependencies, and deduplicate Rolldown under the seven-day dependency cooldown.
- Pin patched Sharp 0.35.4 in the development dependency graph and refresh Vitest, Matrix client, lint/format tooling, pnpm, and eligible transitive dependencies under the seven-day cooldown.
- Add Node 24 runtime CI alongside the Node 22 full gate, cancel superseded PR runs, and update the pinned pnpm setup action; workflow validation now requires Go 1.26 with toolchain 1.27.1 so it can use maintained Go dependencies.

## 0.1.22 - 2026-09-07

**Highlights:** WhatsApp sessions stay connected through reactions and follow-up encrypted messages.

- Keep WhatsApp sessions connected when Baileys sends reactions or established-session encrypted messages by recognizing their standard wire tokens.
- Refresh Zod to 4.5.4 and the development runner to tsx 4.23.13 while preserving the Zod 4.4.3 consumer minimum and seven-day dependency cooldown.
- Refresh the Rolldown bundler used by package compatibility checks and the Go workflow-validation toolchain, align Dependabot version updates with the seven-day cooldown, and retain Node 22 declarations for supported runtimes.
- Stabilize Slack arrival, WhatsApp frame-boundary, and macOS recorder tests without changing product waits or boundary coverage.

## 0.1.21 - 2026-09-02

- Restore compatibility with Zod 4.4.3 so consumers can retain their seven-day dependency cooldown without a Zod exception; align the source checkout's release-age policy to seven days.

## 0.1.20 - 2026-09-02

- Fix bundled consumers failing to load the WhatsApp crypto dependency under isolated dependency layouts; preserve native and JavaScript crypto behavior.
- Refresh compatible dependencies and expand WhatsApp recorder cancellation coverage.

## 0.1.19 - 2026-08-28

- Observe late recorder rejections when WhatsApp shutdown interrupts compressed-frame decoding, preserving prompt cancellation and observer-safe shutdown.

## 0.1.18 - 2026-08-28

- Complete recorder shutdown for Telegram/Baileys observer self-close, repeated close calls, failed WebSocket teardown, and asynchronous lock-acquisition cleanup (#285).
- Fix private artifact creation under restrictive macOS ACLs (#280).
- Initialize provider recorder ownership before readiness and drain admitted persistence on shutdown without waiting for event observers (#283).
- Refresh WebSocket and Matrix client dependencies, pnpm/npm, lint/test tooling, Go workflow tooling dependencies, and CodeQL pins; retain Node 22 typings for compatibility.

## 0.1.17 - 2026-08-14

- Retry mutation-claim acquisition when a live owner releases or replaces the
  claim pathname after a waiter has safely opened its metadata handle.

## 0.1.16 - 2026-08-14

- Expose structured OpenClaw recorder observations and delivery targets so
  provider correlation and thread identity no longer require serialized QA
  target strings, while retaining the existing outbound compatibility API.

## 0.1.15 - 2026-08-13

- Normalize portable Telegram and Mattermost QA targets inside the OpenClaw
  bridges, correlate accepted provider identities authoritatively, and reuse
  admin-injected Mattermost direct channels.
- Wait boundedly for active private-file publication claims so concurrent
  Windows provider-readiness runs serialize only their atomic publications.

## 0.1.14 - 2026-08-07

- Keep normal Baileys WhatsApp sessions connected through startup, presence,
  receipts, keepalive, and participating-group discovery.

## 0.1.13 - 2026-07-30

- Add a canonical Discord local provider server and OpenClaw bridge with REST
  v10, Gateway WebSocket, admin ingress, command registration, and recorder
  evidence for the real Discord plugin channel-driver lane.
- Remove obsolete provider-server aliases, duplicate artifact paths, and fallback readers; require canonical provider-readiness owner records and manifests.

## 0.1.12 - 2026-07-27

### Provider fidelity

- Harden provider-native authentication, ingress, identity, thread, pagination, retry, error, and shutdown semantics across Discord, Feishu, Google Chat, iMessage, Matrix, Mattermost, Microsoft Teams, Signal, Slack, Telegram, WhatsApp, and Zalo.
- Bring Matrix sync and event state, Mattermost REST and WebSocket posts, Signal JSON-RPC and SSE, Slack Events API and rich-text retries, and Zalo polling and webhook delivery closer to their public protocols.
- Tighten Telegram bot readiness, webhook authentication, numeric and username identities, topics, entities, multipart media, message IDs, and Bot API response semantics.
- Make WhatsApp Cloud and Baileys lifecycle, JID mapping, acknowledgement and retry handling, and group delivery failure-safe; randomize XEdDSA signatures and harden handshakes, cryptography, and binary-node resource limits.
- Bound shared HTTP and webhook bodies, response streams, DNS resolution, media types, backpressure, disconnections, and shutdown without exposing credential-bearing diagnostics.

### Runtime and storage

- Make recorder writes durable and replacement-safe across concurrent processes, hardlinks, symlinks, rotation, cursors, and post-commit cleanup failures on Unix and Windows.
- Secure private files, lock roots, ready files, and recorder publication with no-follow identity checks, owner-only ACLs, stale-owner recovery, process fencing, and replacement-safe cleanup.
- Make provider cleanup, lazy adapters, script process trees, watches, timers, retries, and cancellation failure-atomic and bounded.
- Validate callback and JWT timing, keys, cache refreshes, credentials, and registered claims before I/O while preserving infrastructure failures and provider-native status semantics.

### OpenClaw integration

- Version and validate artifact generations, readiness manifests, capability reports, recorder evidence, atomic pointers, migration, and provider-readiness lock recovery.
- Preserve native provider, target, thread, sender, direct-recipient, and accepted-send identities through OpenClaw bridge normalization without conflating local mock proof with OpenClaw execution.

### CLI, documentation, and delivery

- Reject credentials on argv, add bounded stdin and inherited-fd ingress for `serve`, harden config paths, JSON reporting, nonce and regex matching, fixture modes, and shutdown under output backpressure.
- Keep channel setup guidance, provider target examples, the built-in and script-bridge matrix, and the shipped runnable fixture aligned with schema and runtime behavior.
- Strengthen CI, autoreview, dependency review, immutable action and image pins, npm provenance, tag revalidation, package integrity, and release idempotency.
- Refresh runtime, toolchain, and GitHub Actions dependencies, pin patched PostCSS, and move from broken pnpm 11.13.0 to 11.17.0.

### Contributors

- Thanks @vincentkoc for 99 merged provider, runtime, recorder, OpenClaw, and release improvements, and @hannesrudolph for improving the pull-request workflow in #152.

## 0.1.11 - 2026-07-13

- Contain Telegram response delivery failures when clients disconnect during request handling.
- Recover interrupted artifact and recorder writes, publish immutable readiness evidence, and harden private-directory and provider-readiness lock durability.

## 0.1.10 - 2026-07-13

- Emit nested OpenClaw streaming config from the Matrix and Mattermost provider bridges.
- Harden CLI secret ingress and numeric parsing, provider cancellation and script thread propagation, timer bounds, review fixtures, and dependency review coverage.
- Complete final provider remediation across authenticated webhook exposure, native callback decoding, interaction values, target identities, JWT boundaries, and bounded ingress shutdown.
- Fan out queued Signal events, tighten Matrix, Slack, Mattermost, Telegram, and Zalo protocol fidelity, and exercise DNS-pinned webhook delivery.
- Harden OpenClaw Matrix, Slack, Telegram, WhatsApp, Mattermost, and Zalo bridge identity and accepted-send contracts, make WhatsApp transport lifecycle cleanup failure-atomic, and declare the direct-only Baileys outbound subset.
- Harden secondary provider adapters with stable pagination, scoped native IDs, immutable diagnostics redaction, Slack edit normalization, and bounded WhatsApp ingress.
- Harden provider-core webhook hooks, recorder durability and cursor semantics, lazy adapter lifecycle and target parity, and signed-JWT key caching.
- Harden autoreview launchers and release automation, document trusted script manifests, and canonicalize WhatsApp Cloud targets.
- Reject unauthenticated public provider webhooks and tighten Discord, Feishu, Google Chat, Matrix, and Teams inbound protocol validation.
- Enforce native Matrix, Mattermost, Signal, and Slack outcomes, pagination, retries, state, JSON-RPC, WebSocket, HTTP response, and recorder privacy contracts.
- Harden OpenClaw artifact publication identity and cleanup, and align Mattermost, Matrix, Signal, Slack, Telegram, and WhatsApp bridge contracts.
- Bound fixture execution and script input, harden CLI pipe output and manifest parsing, and preserve watch cleanup and stateless inbound progress.
- Harden Telegram, WhatsApp, and Zalo webhook validation, delivery acknowledgement, identity correlation, media metadata, and accepted-send evidence.
- Bound signed-JWT key refreshes and authenticate, decode, or suppress Google Chat, Teams, Feishu, and Discord webhook ingress according to provider contracts.
- Bound recorder tail memory, harden shared provider cleanup and inbound matching, and reject non-global webhook targets.
- Recover backpressured Signal events without recording rejected RPC calls.
- Preserve bounded Matrix transaction replay and limited-sync state, and honor environment identity.
- Validate Mattermost roots, direct users, typing, and post ownership before mutation or delivery.
- Enforce safe Telegram identities while acknowledging valid unsupported updates.
- Align Slack callback, thread-history, and message-text behavior with its native protocol.
- Canonicalize WhatsApp identities and accepted-send evidence, publish webhook batches atomically with bounded retry deduplication, and preserve Zalo updates across disconnects and concurrent polls.
- Harden shared runtime cleanup, terminal and script diagnostics, provider-readiness artifact rollback, test helpers, source maps, and stable release publication.
- Report Crabline provider readiness without claiming OpenClaw execution, require accepted exact-route recorder events for outbound delivery, pin production package exports and public types, and document canonical WhatsApp targets.
- Harden release, CI, config, CLI, package, and OpenClaw artifact and process-identity boundaries.
- Restore provider-native callbacks and authentication, preserve conversation targets and recorder progress, and harden local mock lifecycle and parsing.
- Preserve native server sync, webhook, request-validation, backpressure, and shutdown semantics across Matrix, Mattermost, Signal, Slack, Telegram, and Zalo.
- Bound WhatsApp WebSocket flow control, validate native auth and JID roles, and reject low-order X25519 peers.
- Preserve Zalo polling updates across disconnects and webhook changes, reject future Matrix sync tokens, normalize JSON media types, and bound Signal SSE clients and buffers.
- Authenticate configured Discord interactions, answer native PING requests, exclude outbound mock records from inbound matching, filter WhatsApp webhooks by phone number, and validate loopback pagination limits.
- Bound WhatsApp binary-node complexity and signal bundles, align encoder and decoder limits, preserve coherent X25519 fallback behavior, validate queue startup before listening, keep reconnect delivery FIFO, and accept bounded legacy group JIDs.
- Preserve primary watch and adapter-start failures, retain shutdown handlers through cleanup, validate provider-readiness lock tokens, enforce Zalo probe envelopes, and reject ambiguous config names and formats.
- Preserve provider-native WhatsApp message acknowledgements, legacy group JIDs, bounded inbound admission, WebSocket error isolation, and strict handshake varints.
- Authenticate built-in Telegram, Slack, and Zalo webhooks, bound recorder wait state, accept Slack user send targets, preserve canonical Telegram topics, and complete WhatsApp cleanup after close failures.
- Harden HTTP stream failure handling, bound Mattermost WebSocket delivery, move Slack rate-limit controls out of provider payloads, drain Slack callback bodies, and validate release dispatch and existing release state.
- Harden ready-file replacement and artifact cleanup, use linear-time inbound regex matching, reject blank channel selections, redact malformed JSON details, and preserve slash-containing QA thread targets.
- Hold serve ready-file ownership across startup and shutdown, preserve live manifests on failed replacement, and retain compound cleanup failures.
- Reject invalid matchers and provider/fixture mismatches before side effects, drain aborted provider work before cleanup, preserve frozen primary readiness failures, and recover stale provider-readiness locks after PID reuse.
- Preserve Slack thread scope and validate Telegram command entities.
- Authenticate WhatsApp webhook verification and deliveries and reject malformed batches atomically.
- Cancel silent script watches and redact configured payload secrets from subprocess diagnostics.
- Bind release provenance to exact tag refs, pin the publish npm client, and align Node types with the Node 22 runtime floor.
- Sanitize malformed YAML diagnostics without exposing source lines.
- Bound disconnected inbound queues, expire unauthenticated Mattermost sockets, block mapped private Zalo targets, and enforce absolute webhook deadlines.
- Reject truncated WhatsApp GCM tags, invalid handshake wire types, and trailing binary-node data.
- Randomize externally bound provider credentials, preserve Slack MPIM and Matrix sync errors, bound server shutdown, and enforce safe Zalo webhooks.
- Order lazy cleanup after admitted dispatch, isolate loopback message state, and enforce effective modes and inbound deadlines.
- Fence OpenClaw provider-readiness artifact paths, clean abandoned generations safely, preserve primary probe failures and replacement files, and report post-commit lock cleanup failures.
- Isolate verified release packaging from OIDC-enabled npm publication and inspect the generated tarball before upload.
- Reject Telegram protocol errors returned with HTTP 200 and preserve numeric identities without unsafe integer coercion.
- Retire serve ready files on shutdown, preserve replacement manifests, and redact text-mode credentials unless explicitly requested.
- Pin privileged release workflow actions to immutable revisions.
- Redact inherited secret-named environment values from script diagnostics.
- Verify production tarballs through their installed npm command shims.
- Enforce Telegram method and long-poll contracts, hide shared server exception details, and return native Matrix filter and internal errors.
- Preserve recorder continuity across file replacement, keep fixture waits on one outbound until a match, and require canonical nonce tokens.
- Enforce provider capability and adapter-config contracts, share native target normalization across lazy adapters, and make WhatsApp cleanup terminal.
- Serialize WhatsApp Noise frames per session and reject invalid X25519 peer keys.
- Serialize recorder persistence, atomically switch owner-only OpenClaw provider-readiness generations under ownership-safe renewable locks, secure stable file identities with platform-native permissions, and enforce strict QA target and recorder normalization.
- Make CLI failures machine-readable, preserve stage-specific failure contracts, validate fixture provider references, redact script commands, and verify production-only tarball installs.
- Normalize provider bridge thread IDs and round-trip canonical Telegram topic targets.
- Drain authentication-rejected provider bodies, bound Zalo parsing, and enforce Telegram media fields.
- Hide webhook handler exception details from public 500 responses.
- Implement Telegram `getUpdates` long polling with timeout wakeups, offset confirmation, negative offsets, and shutdown cleanup.
- Restrict releases to stable version tags and resolve workflow-dispatch inputs through exact tag refs before publication.
- Reject ambiguous fixture/config inputs and keep the published CLI, type dependencies, and README assets aligned with their public contract.
- Poll recorder JSONL incrementally while preserving incomplete trailing records.
- Serialize local mock and WhatsApp webhook startup and cleanup, and honor explicit public webhook URL precedence.
- Bound Matrix, Mattermost, Signal, Slack, and WhatsApp request bodies, validate JSON object payloads with native errors, and keep rejected authentication out of recorder events.
- Harden release packaging and retries, and make cleanup scripts portable across supported platforms.
- Export the OpenClaw conversation type from the package root.
- Harden CLI lifecycle cleanup, ready-file publication, run diagnostics, and config validation.
- Harden script provider subprocess limits and result validation, recorder polling and JSONL parsing, and local webhook startup and IPv6 URLs.
- Fix built-in runtime fidelity for Discord component interactions, split UTF-8 script output, and opaque Microsoft Teams conversation IDs.
- Fix provider normalization for loopback pagination and thread codecs, Telegram edited channel posts, Feishu and Matrix thread roots, and complete WhatsApp webhook batches.
- Harden provider server fidelity with idempotent Matrix send transactions, valid Telegram IPv6 URLs, provider-native malformed JSON errors, signed Slack Events API delivery, and bounded Zalo webhook delivery.
- Serve WhatsApp Cloud API requests on provider-native Graph routes, queue acknowledged Baileys inbound messages until a session opens, and bound binary frame decoding.
- Accept uint64 unknown fields in WhatsApp handshakes and bound recursive binary-node decoding.
- Harden OpenClaw bridges for provider-level probe failures, whitespace-preserving message capture, stable symbolic Telegram IDs, and unsupported thread targets.
- Reject invalid Telegram topic IDs in explicit OpenClaw QA targets instead of silently dropping or coercing them.
- Bound every OpenClaw provider probe to five seconds and label timeout failures.

## 0.1.9 - 2026-07-03

- Add in-process provider event observers while retaining JSONL recorder artifacts.

## 0.1.8 - 2026-07-03

- Add the Zalo provider server with an isolated OpenClaw bridge.

## 0.1.7 - 2026-07-01

- Add Telegram native command entities to OpenClaw admin inbound injection.

## 0.1.6 - 2026-06-29

- Add Telegram media send support to the local server for `sendPhoto`, `sendDocument`, `sendVideo`, and `sendAnimation`.

## 0.1.5 - 2026-06-29

- Introduce the initial local provider server APIs and artifact paths.

## 0.1.4 - 2026-06-29

- Add the Baileys WebSocket WhatsApp local provider server for OpenClaw WebSocket URL smoke runs.

## 0.1.3 - 2026-06-26

- Add the Slack local provider server and WhatsApp runtime socket factory to the releasable package.
- Preserve generated WhatsApp inbound message IDs when recorder-backed runtime sockets replay admin inbound messages.

## 0.1.1 - 2026-06-24

- Add the WhatsApp local provider server with Baileys-style mock socket support for OpenClaw QA runs.
- Move OpenClaw local provider binding code to typed per-provider bridge adapters for Telegram and WhatsApp.
- Update release and CI GitHub Actions dependency pins.

## 0.1.0 - 2026-06-23

- Harden deterministic provider mocks, local Telegram APIs, recorder isolation, cleanup, and CLI behavior.
- Add repository security automation, CodeQL, dependency review, stale handling, and provenance-capable npm releases.
- Add package documentation and OpenClaw ecosystem branding.

## 0.0.0 - 2026-06-23

- Harden repository automation, security policy, and npm release plumbing.
