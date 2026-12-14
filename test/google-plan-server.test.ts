import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { startGooglePlanServer, type StartedGooglePlanServer } from "../src/index.js";

const scope =
  "openid email profile https://www.googleapis.com/auth/generative-language.peruserquota";
const redirect = "http://127.0.0.1:8787/oauth2callback?existing=1";
const verifier = "M4GNazSMKHy5-UKxIp6To73IHxqCkhwqNCR7o_BojD8";
const client = "local-test-client";
const hash = (value: string) => createHash("sha256").update(value).digest("base64url");
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const device = () => generateKeyPairSync("ec", { namedCurve: "P-256" });
type Manifest = StartedGooglePlanServer["manifest"];
let server: StartedGooglePlanServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

function proof(
  audience: string,
  key: ReturnType<typeof device>,
  claims: Record<string, unknown> = {},
) {
  const jwt =
    encode({ typ: "dpop+jwt", alg: "ES256", jwk: key.publicKey.export({ format: "jwk" }) }) +
    "." +
    encode({
      htm: "POST",
      htu: audience,
      iat: Math.floor(Date.now() / 1000),
      jti: randomUUID(),
      ...claims,
    });
  return (
    jwt +
    "." +
    sign("sha256", Buffer.from(jwt), { key: key.privateKey, dsaEncoding: "ieee-p1363" }).toString(
      "base64url",
    )
  );
}

function authorize(manifest: Manifest, overrides: Record<string, string> = {}) {
  const query = new URLSearchParams({
    client_id: client,
    response_type: "code",
    redirect_uri: redirect,
    scope,
    code_challenge: hash(verifier),
    code_challenge_method: "S256",
    state: "client-state",
    nonce: "oidc-nonce",
    ...overrides,
  });
  return fetch(manifest.authorizeUrl + "?" + query, { redirect: "manual" });
}

function token(manifest: Manifest, form: Record<string, string>, dpop?: string) {
  return fetch(manifest.tokenUrl, {
    method: "POST",
    headers: dpop ? { dpop } : {},
    body: new URLSearchParams({ client_id: client, ...form }),
  });
}

async function prepareExchange(manifest: Manifest) {
  const response = await authorize(manifest);
  expect(response.status).toBe(302);
  const callback = new URL(response.headers.get("location") ?? "");
  expect(callback.origin + callback.pathname).toBe("http://127.0.0.1:8787/oauth2callback");
  expect(callback.searchParams.get("existing")).toBe("1");
  expect(callback.searchParams.get("state")).toBe("client-state");
  const code = callback.searchParams.get("code") ?? "";
  expect(code).not.toBe("");
  return {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirect,
    code_verifier: verifier,
  };
}

function turn(
  url: string,
  access: string,
  stream = true,
  extraHeaders: Record<string, string> = {},
  input: unknown = [{ type: "text", text: "ping" }],
) {
  return fetch(url, {
    method: "POST",
    headers: {
      authorization: "Bearer " + access,
      "content-type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify({
      model: "gemini-3.5-flash",
      input,
      stream,
    }),
  });
}

async function signIn(manifest: Manifest): Promise<string> {
  const exchange = await prepareExchange(manifest);
  const result = await token(
    manifest,
    exchange,
    proof(manifest.tokenAudience, device(), { jti: hash(exchange.code) }),
  );
  expect(result.status).toBe(200);
  return ((await result.json()) as { access_token: string }).access_token;
}

const text = { type: "text", text: "ping" };
const userInput = { type: "user_input", content: [text] };
const modelOutput = { type: "model_output", content: [{ type: "text", text: "pong" }] };
const thought = { type: "thought", signature: "opaque-thought-signature" };
const timestamp = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u;

function expectInteractionTimestamps(interaction: Record<string, unknown>) {
  expect(interaction.created).toMatch(timestamp);
  expect(interaction.updated).toMatch(timestamp);
  const created = Date.parse(String(interaction.created));
  const updated = Date.parse(String(interaction.updated));
  expect(Number.isFinite(created)).toBe(true);
  expect(updated).toBeGreaterThanOrEqual(created);
}

function interactionFromEvent(frame: string | undefined): Record<string, unknown> {
  const data = frame?.split("\n")[1]?.slice("data: ".length) ?? "";
  return (JSON.parse(data) as { interaction: Record<string, unknown> }).interaction;
}

it.each([
  { name: "a literal string", input: "ping" },
  { name: "a singleton text object", input: text },
  { name: "a list of text content", input: [text, { type: "text", text: "again" }] },
  {
    name: "a transcript with a signature-only thought",
    input: [userInput, thought, modelOutput, userInput],
  },
  {
    name: "a transcript with a signed thought and an empty summary",
    input: [userInput, { ...thought, summary: [] }, modelOutput, userInput],
  },
  {
    name: "a transcript with a text thought summary",
    input: [userInput, { type: "thought", summary: [text] }, modelOutput, userInput],
  },
])("accepts $name", async ({ input }) => {
  server = await startGooglePlanServer();
  const { manifest } = server;
  const access = await signIn(manifest);
  const result = await turn(manifest.interactionsUrl, access, false, {}, input);
  expect(result.status).toBe(200);
  expect(await result.json()).toMatchObject({ status: "completed" });
});

it.each([
  { name: "null", input: null },
  { name: "a singleton text object without text", input: { type: "text" } },
  { name: "a singleton transcript step", input: userInput },
  { name: "an empty list", input: [] },
  { name: "a primitive array item", input: [42] },
  { name: "a non-string text value", input: [text, { type: "text", text: 42 }] },
  { name: "unsupported content", input: [text, { type: "image", uri: "example.png" }] },
  { name: "mixed content and steps", input: [text, userInput] },
  { name: "mixed steps and content", input: [userInput, text] },
  { name: "a step without content", input: [{ type: "user_input" }] },
  { name: "a step with non-array content", input: [{ type: "model_output", content: text }] },
  { name: "a step with empty content", input: [{ type: "user_input", content: [] }] },
  { name: "a malformed nested content item", input: [{ type: "model_output", content: [null] }] },
  { name: "an unsupported step", input: [userInput, { type: "function_call", name: "lookup" }] },
  { name: "an empty thought", input: [userInput, { type: "thought" }] },
  {
    name: "an empty thought summary without a signature",
    input: [{ type: "thought", summary: [] }],
  },
  { name: "a thought with a non-string signature", input: [{ ...thought, signature: 42 }] },
  { name: "a thought with a malformed summary", input: [{ ...thought, summary: [42] }] },
])("rejects $name", async ({ input }) => {
  server = await startGooglePlanServer();
  const { manifest } = server;
  const access = await signIn(manifest);
  const result = await turn(manifest.interactionsUrl, access, false, {}, input);
  expect(result.status).toBe(400);
  expect(await result.json()).toMatchObject({ error: { code: 400, status: "INVALID_ARGUMENT" } });
});

it("exchanges a PKCE code, negotiates refresh DPoP nonce, and streams a bearer-only turn", async () => {
  server = await startGooglePlanServer({
    tokenAudience: "google",
    responseText: "synthetic plan response",
  });
  const { manifest } = server;
  const key = device();
  const exchange = await prepareExchange(manifest);
  const jti = hash(exchange.code);
  const wrongAudience = await token(manifest, exchange, proof(manifest.tokenUrl, key, { jti }));
  expect(wrongAudience.status).toBe(400);
  expect(await wrongAudience.json()).toEqual({ error: "invalid_dpop_proof" });
  const signedIn = await token(
    manifest,
    exchange,
    proof("https://oauth2.googleapis.com/token", key, { jti }),
  );
  expect(signedIn.status).toBe(200);
  expect(signedIn.headers.get("cache-control")).toBe("no-store");
  expect(signedIn.headers.get("dpop-nonce")).toBeTruthy();
  const tokens = (await signedIn.json()) as { refresh_token: string; id_token: string };
  expect(tokens).toMatchObject({
    expires_in: 3600,
    refresh_token_expires_in: 604800,
    token_type: "Bearer",
    scope,
  });
  const claims = JSON.parse(
    Buffer.from(tokens.id_token.split(".")[1] ?? "", "base64url").toString("utf8"),
  ) as unknown;
  expect(claims).toMatchObject({
    iss: "https://accounts.google.com",
    aud: client,
    nonce: "oidc-nonce",
    sub: "crabline-google-plan-account",
    email: "crabline-plan@example.invalid",
  });
  const refresh = { grant_type: "refresh_token", refresh_token: tokens.refresh_token };
  const challengeProof = proof(manifest.tokenAudience, key);
  const challenge = await token(manifest, refresh, challengeProof);
  expect(challenge.status).toBe(400);
  expect(await challenge.json()).toEqual({ error: "use_dpop_nonce" });
  const nonce = challenge.headers.get("dpop-nonce");
  expect(nonce).toBeTruthy();
  expect(await (await token(manifest, refresh, challengeProof)).json()).toEqual({
    error: "invalid_dpop_proof",
  });
  const foreignDevice = await token(
    manifest,
    refresh,
    proof(manifest.tokenAudience, device(), { nonce }),
  );
  expect(await foreignDevice.json()).toEqual({ error: "invalid_dpop_proof" });
  const refreshed = await token(manifest, refresh, proof(manifest.tokenAudience, key, { nonce }));
  expect(refreshed.status).toBe(200);
  const nextNonce = refreshed.headers.get("dpop-nonce");
  expect(nextNonce).toBeTruthy();
  expect(nextNonce).not.toBe(nonce);
  const modelToken = (await refreshed.json()) as { access_token: string };
  expect(modelToken).not.toHaveProperty("refresh_token");
  expect(
    (await token(manifest, refresh, proof(manifest.tokenAudience, key, { nonce: nextNonce })))
      .status,
  ).toBe(200);

  const { access_token: access } = modelToken;
  const model = await turn(manifest.interactionsUrl, access);
  expect(model.status).toBe(200);
  expect(model.headers.get("content-type")).toBe("text/event-stream");
  const events = (await model.text()).trim().split("\n\n");
  expect(events.map((frame) => frame.split("\n")[0])).toEqual([
    "event: interaction.created",
    "event: step.start",
    "event: step.delta",
    "event: step.stop",
    "event: interaction.completed",
  ]);
  expect(events[2]).toContain('"text":"synthetic plan response"');
  expect(events[4]).toContain('"total_output_tokens":1');
  const created = interactionFromEvent(events[0]);
  const completed = interactionFromEvent(events[4]);
  expect(created).toMatchObject({ status: "in_progress" });
  expect(completed).toMatchObject({
    id: created.id,
    created: created.created,
    status: "completed",
  });
  expectInteractionTimestamps(created);
  expectInteractionTimestamps(completed);
  const nonStreaming = await turn(manifest.interactionsUrl, access, false);
  expect(nonStreaming.status).toBe(200);
  const interaction = (await nonStreaming.json()) as Record<string, unknown>;
  expectInteractionTimestamps(interaction);
  expect(interaction).toMatchObject({
    status: "completed",
    steps: [
      {
        type: "model_output",
        content: [{ type: "text", text: "synthetic plan response" }],
      },
    ],
  });
  expect((await turn(manifest.interactionsUrl, "foreign-token")).status).toBe(401);
  expect(
    (await turn(manifest.interactionsUrl, access, true, { "x-goog-api-key": "fixture-key" }))
      .status,
  ).toBe(400);
  expect((await turn(manifest.interactionsUrl + "?key=fixture-key", access)).status).toBe(400);
  expect((await turn(manifest.baseUrl + "/v1beta/interactions", access)).status).toBe(404);
  expect(
    (await turn(manifest.baseUrl + "/v1beta/models/example:streamGenerateContent", access)).status,
  ).toBe(404);
});

it("rejects off-loopback redirects and doesn't spend codes on invalid PKCE or DPoP", async () => {
  server = await startGooglePlanServer();
  const { manifest } = server;
  expect(manifest.tokenAudience).toBe(manifest.tokenUrl);
  const unsafe = await authorize(manifest, {
    redirect_uri: "http://localhost.example.invalid/oauth2callback",
  });
  expect(unsafe.status).toBe(400);
  expect(unsafe.headers.has("location")).toBe(false);
  const exchange = await prepareExchange(manifest);
  const key = device();
  const jti = hash(exchange.code);
  const valid = proof(manifest.tokenAudience, key, { jti });
  expect(await (await token(manifest, exchange)).json()).toEqual({ error: "invalid_dpop_proof" });
  expect(
    await (await token(manifest, { ...exchange, code_verifier: verifier + "x" }, valid)).json(),
  ).toEqual({ error: "invalid_grant" });
  expect(await (await token(manifest, { ...exchange, client_id: "other" }, valid)).json()).toEqual({
    error: "invalid_grant",
  });
  expect(
    await (await token(manifest, exchange, proof(manifest.tokenAudience, key))).json(),
  ).toEqual({ error: "invalid_dpop_proof" });
  expect(
    await (
      await token(manifest, exchange, proof(manifest.tokenAudience, key, { jti, iat: 1 }))
    ).json(),
  ).toEqual({ error: "invalid_dpop_proof" });
  const corrupt =
    valid.slice(0, valid.lastIndexOf(".") + 1) + Buffer.alloc(64).toString("base64url");
  expect(await (await token(manifest, exchange, corrupt)).json()).toEqual({
    error: "invalid_dpop_proof",
  });
  expect((await token(manifest, exchange, valid)).status).toBe(200);
  const reused = await token(manifest, exchange, proof(manifest.tokenAudience, device(), { jti }));
  expect(await reused.json()).toEqual({ error: "invalid_grant" });
});

it("returns native monthly quota exhaustion only to an authenticated plan request", async () => {
  server = await startGooglePlanServer({ interactionStatus: "quota-exhausted" });
  const { manifest } = server;
  const exchange = await prepareExchange(manifest);
  const response = await token(
    manifest,
    exchange,
    proof(manifest.tokenAudience, device(), { jti: hash(exchange.code) }),
  );
  const identity = (await response.json()) as { access_token: string };
  expect((await turn(manifest.interactionsUrl, "unrelated")).status).toBe(401);
  const result = await turn(manifest.interactionsUrl, identity.access_token);
  expect(result.status).toBe(429);
  expect(await result.json()).toMatchObject({
    error: { code: 429, status: "RESOURCE_EXHAUSTED", message: expect.stringContaining("Monthly") },
  });
});
