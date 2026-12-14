import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  verify,
} from "node:crypto";
import type { IncomingMessage } from "node:http";
import {
  isJsonMediaType,
  isJsonObject,
  parseRequestBody,
  readBody,
  RequestBodyTooLargeError,
  startHttpJsonServer,
} from "./http.js";

const AUTHORIZE_PATH = "/o/oauth2/v2/auth";
const TOKEN_PATH = "/token";
const INTERACTIONS_PATH = "/v1beta/interactions:createPerUserQuota";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const PLAN_SCOPE = "https://www.googleapis.com/auth/generative-language.peruserquota";
const ACCESS_SECONDS = 3600;
const REFRESH_SECONDS = 7 * 24 * 3600;
const PROOF_SKEW_SECONDS = 60;
const PKCE_VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/u;
const SHA256_URL = /^[A-Za-z0-9_-]{43}$/u;
const NO_STORE = { "cache-control": "no-store", pragma: "no-cache" };

type Expiring = { expires: number };
type Authorization = Expiring & {
  client: string;
  redirect: string;
  challenge: string;
  scope: string;
  oidcNonce: string | null;
};
type RefreshGrant = Expiring & {
  client: string;
  scope: string;
  key: string;
  nonce: string;
};

export type StartGooglePlanServerParams = {
  port?: number;
  /** Use the canonical Google token URI in proofs when a test remaps transport only. */
  tokenAudience?: "local" | "google";
  responseText?: string;
  interactionStatus?: "ok" | "quota-exhausted";
};

export type StartedGooglePlanServer = {
  manifest: {
    provider: "google-plan";
    baseUrl: string;
    authorizeUrl: string;
    tokenUrl: string;
    tokenAudience: string;
    interactionsUrl: string;
  };
  close(): Promise<void>;
};

const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url");
const opaque = () => randomBytes(24).toString("base64url");
const nowSeconds = () => Math.floor(Date.now() / 1000);
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function oauthError(error: string, nonce?: string): Response {
  return Response.json(
    { error },
    {
      status: 400,
      headers: { ...NO_STORE, ...(nonce ? { "dpop-nonce": nonce } : {}) },
    },
  );
}

function apiError(code: number, status: string, message: string): Response {
  return Response.json(
    { error: { code, status, message } },
    {
      status: code,
      ...(code === 401 ? { headers: { "www-authenticate": 'Bearer error="invalid_token"' } } : {}),
    },
  );
}

function getLive<T extends Expiring>(map: Map<string, T>, key: string | null | undefined) {
  const value = key ? map.get(key) : undefined;
  return value && value.expires > nowSeconds() ? value : undefined;
}

function pruneExpired<T extends Expiring>(map: Map<string, T>, now: number): void {
  for (const [key, value] of map) {
    if (value.expires <= now) {
      map.delete(key);
    }
  }
}

function loopbackRedirect(value: string | null): URL | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const url = new URL(value);
    if (
      url.protocol === "http:" &&
      ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.hash
    ) {
      return url;
    }
  } catch {
    // Do not redirect invalid requests.
  }
  return undefined;
}

function parseProof(header: string | undefined, audience: string) {
  if (!header || header.length > 4096) {
    return undefined;
  }
  try {
    const [encodedHeader, encodedClaims, signature] = header.split(".");
    if (
      !encodedHeader ||
      !encodedClaims ||
      !signature ||
      !/^[\w-]+\.[\w-]+\.[\w-]+$/u.test(header)
    ) {
      return undefined;
    }
    const protectedHeader: unknown = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8"),
    );
    const claims: unknown = JSON.parse(Buffer.from(encodedClaims, "base64url").toString("utf8"));
    if (
      !isJsonObject(protectedHeader) ||
      protectedHeader.typ !== "dpop+jwt" ||
      protectedHeader.alg !== "ES256" ||
      protectedHeader.crit !== undefined ||
      !isJsonObject(protectedHeader.jwk) ||
      !isJsonObject(claims)
    ) {
      return undefined;
    }
    const { kty, crv, x, y, d } = protectedHeader.jwk;
    if (
      kty !== "EC" ||
      crv !== "P-256" ||
      typeof x !== "string" ||
      typeof y !== "string" ||
      !SHA256_URL.test(x) ||
      !SHA256_URL.test(y) ||
      d !== undefined
    ) {
      return undefined;
    }
    const { htm, htu, jti, iat, nonce } = claims;
    if (
      htm !== "POST" ||
      htu !== audience ||
      typeof jti !== "string" ||
      !jti ||
      typeof iat !== "number" ||
      !Number.isInteger(iat) ||
      Math.abs(iat - nowSeconds()) > PROOF_SKEW_SECONDS ||
      (nonce !== undefined && typeof nonce !== "string")
    ) {
      return undefined;
    }
    const jwk = { crv, kty, x, y };
    const key = createPublicKey({ key: jwk, format: "jwk" });
    if (
      !verify(
        "sha256",
        Buffer.from(encodedHeader + "." + encodedClaims),
        { key, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature, "base64url"),
      )
    ) {
      return undefined;
    }
    return { key: sha256(JSON.stringify(jwk)), jti, iat, nonce };
  } catch {
    return undefined;
  }
}

function tokenForm(request: IncomingMessage) {
  const contentType = request.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
  return contentType === "application/x-www-form-urlencoded"
    ? readBody(request, 16 * 1024).then((body) => new URLSearchParams(body.toString("utf8")))
    : undefined;
}

function isTextContent(value: unknown): boolean {
  return isJsonObject(value) && value.type === "text" && typeof value.text === "string";
}

function isTextList(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(isTextContent);
}

function isTextStep(value: unknown): boolean {
  if (!isJsonObject(value)) {
    return false;
  }
  switch (value.type) {
    case "user_input":
    case "model_output":
      return isTextList(value.content);
    case "thought": {
      const { signature, summary } = value;
      const hasSignature = typeof signature === "string" && signature.length > 0;
      const isSummary = Array.isArray(summary) && summary.every(isTextContent);
      return (
        (signature === undefined || hasSignature) &&
        (summary === undefined || isSummary) &&
        (hasSignature || (isSummary && summary.length > 0))
      );
    }
    default:
      return false;
  }
}

function isTextInteractionInput(input: unknown): boolean {
  return (
    typeof input === "string" ||
    isTextContent(input) ||
    isTextList(input) ||
    (Array.isArray(input) && input.length > 0 && input.every(isTextStep))
  );
}

function textInteraction(model: string, text: string, stream: boolean): Response {
  const timestamp = new Date().toISOString();
  const created = {
    id: "v1_" + opaque(),
    object: "interaction",
    model,
    status: "in_progress",
    created: timestamp,
    updated: timestamp,
  };
  const usage = { total_input_tokens: 1, total_output_tokens: 1, total_tokens: 2 };
  const completed = { ...created, status: "completed", usage };
  const delta = { type: "text", text };
  if (!stream) {
    return Response.json({ ...completed, steps: [{ type: "model_output", content: [delta] }] });
  }
  const events: Array<[string, Record<string, unknown>]> = [
    ["interaction.created", { interaction: created }],
    ["step.start", { index: 0, step: { type: "model_output" } }],
    ["step.delta", { index: 0, delta }],
    ["step.stop", { index: 0 }],
    ["interaction.completed", { interaction: completed }],
  ];
  return new Response(
    events
      .map(
        ([event, data]) =>
          "event: " + event + "\ndata: " + JSON.stringify({ ...data, event_type: event }) + "\n\n",
      )
      .join(""),
    { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } },
  );
}

/** Local-only Google OAuth and Gemini per-user quota Interactions mock. */
export async function startGooglePlanServer(
  params: StartGooglePlanServerParams = {},
): Promise<StartedGooglePlanServer> {
  const codes = new Map<string, Authorization>();
  const grants = new Map<string, RefreshGrant>();
  const access = new Map<string, Expiring>();
  const proofs = new Map<string, Expiring>();
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  let origin: URL;
  let tokenAudience: string;

  function issueAccess(scope: string) {
    const token = "mock-access-" + opaque();
    pruneExpired(access, nowSeconds());
    access.set(token, { expires: nowSeconds() + ACCESS_SECONDS });
    return { access_token: token, expires_in: ACCESS_SECONDS, token_type: "Bearer", scope };
  }

  function authorize(url: URL): Response {
    const q = url.searchParams;
    const client = q.get("client_id");
    const redirect = q.get("redirect_uri");
    const callback = loopbackRedirect(redirect);
    const challenge = q.get("code_challenge");
    const scope = q.get("scope");
    if (
      !client ||
      !redirect ||
      !callback ||
      !challenge ||
      !SHA256_URL.test(challenge) ||
      q.get("code_challenge_method") !== "S256" ||
      q.get("response_type") !== "code" ||
      !scope?.split(/\s+/u).includes(PLAN_SCOPE)
    ) {
      return oauthError("invalid_request");
    }
    const code = opaque();
    pruneExpired(codes, nowSeconds());
    codes.set(code, {
      client,
      redirect,
      challenge,
      scope,
      oidcNonce: q.get("nonce"),
      expires: nowSeconds() + 300,
    });
    callback.searchParams.set("code", code);
    const state = q.get("state");
    if (state !== null) {
      callback.searchParams.set("state", state);
    }
    return new Response(null, {
      status: 302,
      headers: { ...NO_STORE, location: callback.href, "referrer-policy": "no-referrer" },
    });
  }

  async function handleToken(request: IncomingMessage): Promise<Response> {
    const form = await tokenForm(request);
    const client = form?.get("client_id");
    if (!form || !client || new Set(form.keys()).size !== form.size) {
      return oauthError("invalid_request");
    }
    const grantType = form.get("grant_type");
    if (grantType !== "authorization_code" && grantType !== "refresh_token") {
      return oauthError("unsupported_grant_type");
    }
    const header = request.headers.dpop;
    const proof = parseProof(typeof header === "string" ? header : undefined, tokenAudience);
    if (!proof) {
      return oauthError("invalid_dpop_proof");
    }
    const now = nowSeconds();
    const replayKey = proof.key + ":" + proof.jti;
    pruneExpired(proofs, now);
    if (proofs.has(replayKey)) {
      return oauthError("invalid_dpop_proof");
    }
    if (grantType === "authorization_code") {
      const code = form.get("code") ?? "";
      const grant = getLive(codes, code);
      const verifier = form.get("code_verifier") ?? "";
      if (
        !grant ||
        grant.client !== client ||
        grant.redirect !== form.get("redirect_uri") ||
        !PKCE_VERIFIER.test(verifier) ||
        sha256(verifier) !== grant.challenge
      ) {
        return oauthError("invalid_grant");
      }
      if (proof.jti !== sha256(code)) {
        return oauthError("invalid_dpop_proof");
      }
      proofs.set(replayKey, { expires: proof.iat + PROOF_SKEW_SECONDS + 1 });
      codes.delete(code);
      pruneExpired(grants, now);
      const refresh = "mock-refresh-" + opaque();
      const nonce = opaque();
      grants.set(refresh, {
        nonce,
        client,
        scope: grant.scope,
        key: proof.key,
        expires: now + REFRESH_SECONDS,
      });
      const identity = grant.scope.split(/\s+/u).includes("openid")
        ? {
            id_token: (() => {
              const input =
                encode({ typ: "JWT", alg: "ES256" }) +
                "." +
                encode({
                  iss: "https://accounts.google.com",
                  aud: client,
                  iat: now,
                  exp: now + ACCESS_SECONDS,
                  sub: "crabline-google-plan-account",
                  email: "crabline-plan@example.invalid",
                  email_verified: true,
                  ...(grant.oidcNonce !== null ? { nonce: grant.oidcNonce } : {}),
                });
              return (
                input +
                "." +
                sign("sha256", Buffer.from(input), {
                  key: privateKey,
                  dsaEncoding: "ieee-p1363",
                }).toString("base64url")
              );
            })(),
          }
        : {};
      return Response.json(
        {
          ...issueAccess(grant.scope),
          ...identity,
          refresh_token: refresh,
          refresh_token_expires_in: REFRESH_SECONDS,
        },
        { headers: { ...NO_STORE, "dpop-nonce": nonce } },
      );
    }
    const grant = getLive(grants, form.get("refresh_token"));
    if (!grant || grant.client !== client) {
      return oauthError("invalid_grant");
    }
    if (grant.key !== proof.key) {
      return oauthError("invalid_dpop_proof");
    }
    proofs.set(replayKey, { expires: proof.iat + PROOF_SKEW_SECONDS + 1 });
    if (grant.nonce !== proof.nonce) {
      grant.nonce = opaque();
      return oauthError("use_dpop_nonce", grant.nonce);
    }
    grant.nonce = opaque();
    return Response.json(issueAccess(grant.scope), {
      headers: { ...NO_STORE, "dpop-nonce": grant.nonce },
    });
  }

  async function interact(request: IncomingMessage, url: URL): Promise<Response> {
    if (
      request.headers["x-goog-api-key"] !== undefined ||
      request.headers["x-goog-user-project"] !== undefined ||
      request.headers.dpop !== undefined ||
      url.searchParams.has("key")
    ) {
      return apiError(400, "INVALID_ARGUMENT", "Expected only OAuth Bearer authentication.");
    }
    const provided = /^Bearer (\S+)$/iu.exec(request.headers.authorization ?? "")?.[1];
    if (!getLive(access, provided)) {
      return apiError(401, "UNAUTHENTICATED", "Request had invalid authentication credentials.");
    }
    if (!isJsonMediaType(request.headers["content-type"] ?? "")) {
      return apiError(400, "INVALID_ARGUMENT", "Expected a JSON request.");
    }
    const body = await parseRequestBody(request);
    if (
      typeof body.model !== "string" ||
      !body.model.trim() ||
      (body.stream !== undefined && typeof body.stream !== "boolean")
    ) {
      return apiError(400, "INVALID_ARGUMENT", "Expected a model and optional stream flag.");
    }
    if (!isTextInteractionInput(body.input)) {
      return apiError(
        400,
        "INVALID_ARGUMENT",
        "Expected text content or a text transcript in input.",
      );
    }
    return params.interactionStatus === "quota-exhausted"
      ? apiError(429, "RESOURCE_EXHAUSTED", "Monthly Google AI Ultra allowance exhausted.")
      : textInteraction(body.model, params.responseText ?? "pong", body.stream === true);
  }

  const transport = await startHttpJsonServer({
    host: "127.0.0.1",
    port: params.port ?? 0,
    serverName: "Google plan",
    async handle(request) {
      // Reject arbitrary Host headers (e.g. a browser reaching loopback through DNS rebinding).
      if (
        request.headers.host !== origin.host ||
        !request.url?.startsWith("/") ||
        request.url.startsWith("//")
      ) {
        return apiError(400, "INVALID_ARGUMENT", "Expected a local request.");
      }
      const url = new URL(request.url, origin);
      if (url.pathname === AUTHORIZE_PATH && request.method === "GET") {
        return authorize(url);
      }
      if (url.pathname === TOKEN_PATH && request.method === "POST") {
        return await handleToken(request);
      }
      if (url.pathname === INTERACTIONS_PATH && request.method === "POST") {
        return await interact(request, url);
      }
      return apiError(404, "NOT_FOUND", "Requested route was not found.");
    },
    handleError(error, request) {
      if (request.url?.split("?", 1)[0] === TOKEN_PATH) {
        return oauthError("invalid_request");
      }
      if (error instanceof RequestBodyTooLargeError) {
        return apiError(413, "INVALID_ARGUMENT", "Request body is too large.");
      }
      return apiError(400, "INVALID_ARGUMENT", "Invalid request.");
    },
  });
  origin = new URL(transport.baseUrl);
  tokenAudience =
    params.tokenAudience === "google" ? GOOGLE_TOKEN_URL : transport.baseUrl + TOKEN_PATH;
  return {
    manifest: {
      provider: "google-plan",
      baseUrl: transport.baseUrl,
      authorizeUrl: transport.baseUrl + AUTHORIZE_PATH,
      tokenUrl: transport.baseUrl + TOKEN_PATH,
      tokenAudience,
      interactionsUrl: transport.baseUrl + INTERACTIONS_PATH,
    },
    close: transport.close,
  };
}
