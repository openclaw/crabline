import { validateHeaderValue } from "node:http";
import { BlockList, isIP } from "node:net";
import { z } from "zod";
import { DEFAULT_WEBHOOKS } from "./webhooks.js";
import { isCanonicalHttpPath } from "../core/http-path.js";
import { isValidNonceFixtureId, NONCE_FIXTURE_ID_ERROR } from "../core/nonces.js";
import { inboundRegexSafetyError } from "../core/safe-regex.js";

export const FIXTURE_MODES = ["probe", "send", "roundtrip", "agent"] as const;
const LOOPBACK_ADDRESSES = new BlockList();
LOOPBACK_ADDRESSES.addSubnet("127.0.0.0", 8, "ipv4");
LOOPBACK_ADDRESSES.addAddress("::1", "ipv6");
LOOPBACK_ADDRESSES.addSubnet("::ffff:127.0.0.0", 104, "ipv6");
const MAX_FIXTURE_RETRIES = 10;
const MAX_TIMER_MS = 2_147_483_647;
const TimerMsSchema = z
  .number()
  .int()
  .max(MAX_TIMER_MS, "timer duration must be at most 2147483647ms");
export const INBOUND_AUTHORS = ["assistant", "user", "system", "any"] as const;
export const INBOUND_STRATEGIES = ["contains", "exact", "regex"] as const;
export const INBOUND_NONCE_MODES = ["contains", "exact", "ignore"] as const;
export const BUILTIN_ADAPTERS = [
  "discord",
  "feishu",
  "googlechat",
  "imessage",
  "loopback",
  "matrix",
  "mattermost",
  "msteams",
  "script",
  "slack",
  "telegram",
  "whatsapp",
  "zalo",
] as const;
export const PROVIDER_PLATFORMS = [
  "bluebubbles",
  "discord",
  "feishu",
  "googlechat",
  "imessage",
  "irc",
  "line",
  "loopback",
  "matrix",
  "mattermost",
  "msteams",
  "nextcloudtalk",
  "nostr",
  "signal",
  "slack",
  "synologychat",
  "telegram",
  "tlon",
  "twitch",
  "webchat",
  "whatsapp",
  "zalo",
  "zalouser",
] as const;

type BuiltinAdapterName = (typeof BUILTIN_ADAPTERS)[number];
type ProviderPlatformName = (typeof PROVIDER_PLATFORMS)[number];
type FixtureModeConstraintInput = {
  inboundMatch: {
    nonce: (typeof INBOUND_NONCE_MODES)[number];
    pattern?: string | undefined;
    strategy: (typeof INBOUND_STRATEGIES)[number];
  };
  mode: (typeof FIXTURE_MODES)[number];
  retries: number;
};

type FixtureModeValidationIssue = {
  message: string;
  path: ["inboundMatch", "nonce" | "strategy"];
};

export function fixtureModeValidationIssue(
  value: FixtureModeConstraintInput,
): FixtureModeValidationIssue | undefined {
  if (
    (value.mode === "roundtrip" || value.mode === "agent") &&
    value.retries > 0 &&
    value.inboundMatch.nonce === "ignore"
  ) {
    return {
      message: `${value.mode} mode cannot retry when inboundMatch.nonce=ignore because a late reply from an earlier attempt could be accepted`,
      path: ["inboundMatch", "nonce"],
    };
  }
  if (
    value.mode === "agent" &&
    value.inboundMatch.strategy === "exact" &&
    value.inboundMatch.pattern
  ) {
    return {
      message:
        "agent mode cannot use inboundMatch.strategy=exact with a static pattern because replies must include the generated ACK nonce",
      path: ["inboundMatch", "strategy"],
    };
  }
  return undefined;
}

const HttpUrlSchema = z
  .string()
  .url()
  .refine((value) => {
    try {
      const protocol = new URL(value).protocol;
      return protocol === "http:" || protocol === "https:";
    } catch {
      return false;
    }
  }, "URL must use http or https");

const HttpsUrlSchema = HttpUrlSchema.refine((value) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}, "URL must use https");

const NonBlankSecretSchema = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0, "secret must not be blank");

const HeaderValueSchema = NonBlankSecretSchema.refine(
  (value) => value === value.trim(),
  "secret must not contain surrounding whitespace",
).refine((value) => {
  try {
    validateHeaderValue("x-crabline-secret", value);
    return true;
  } catch {
    return false;
  }
}, "secret must be a valid HTTP header value");

const WebhookPathSchema = z
  .string()
  .min(1)
  .startsWith("/", "webhook path must start with /")
  .refine(isCanonicalHttpPath, "webhook path must be a canonical URL pathname");

function isLoopbackHost(host: string): boolean {
  const normalized = host
    .trim()
    .replace(/^\[(.*)\]$/u, "$1")
    .toLowerCase()
    .replace(/\.$/u, "");
  if (normalized === "localhost" || normalized.endsWith(".localhost")) {
    return true;
  }
  const family = isIP(normalized);
  return family === 4
    ? LOOPBACK_ADDRESSES.check(normalized, "ipv4")
    : family === 6
      ? LOOPBACK_ADDRESSES.check(normalized, "ipv6")
      : false;
}

function inferProviderPlatform(adapter: BuiltinAdapterName): ProviderPlatformName | undefined {
  if (adapter === "script") {
    return undefined;
  }

  return adapter;
}

const TargetSchema = z.strictObject({
  id: z.string().min(1),
  channelId: z.string().min(1).optional(),
  threadId: z.string().min(1).optional(),
  behavior: z.enum(["agent", "echo", "sink"]).optional(),
  metadata: z.record(z.string(), z.string()).default({}),
});

const InboundMatchSchema = z
  .strictObject({
    author: z.enum(INBOUND_AUTHORS).default("assistant"),
    nonce: z.enum(INBOUND_NONCE_MODES).default("contains"),
    pattern: z.string().min(1).optional(),
    strategy: z.enum(INBOUND_STRATEGIES).default("contains"),
  })
  .superRefine((value, ctx) => {
    if (value.strategy === "exact" && value.pattern && value.nonce !== "ignore") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "inboundMatch.strategy=exact requires inboundMatch.nonce=ignore",
        path: ["nonce"],
      });
    }
    if (value.strategy !== "regex" || !value.pattern) {
      return;
    }
    const safetyError = inboundRegexSafetyError(value.pattern);
    if (safetyError?.startsWith("must contain at most ")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `inboundMatch.pattern ${safetyError}`,
        path: ["pattern"],
      });
      return;
    }
    try {
      RegExp(value.pattern, "u");
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "inboundMatch.pattern must be a valid Unicode regular expression",
        path: ["pattern"],
      });
      return;
    }
    if (safetyError) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `inboundMatch.pattern ${safetyError}`,
        path: ["pattern"],
      });
    }
  });

const ScriptCommandSchema = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0, "script command must not be blank");

const ScriptCommandsSchema = z.strictObject({
  probe: ScriptCommandSchema.optional(),
  send: ScriptCommandSchema.optional(),
  waitForInbound: ScriptCommandSchema.optional(),
  watch: ScriptCommandSchema.optional(),
});

const LoopbackConfigSchema = z.strictObject({
  delayMs: TimerMsSchema.min(0).default(25),
});

const ScriptConfigSchema = z.strictObject({
  commands: ScriptCommandsSchema,
  cwd: z.string().min(1).optional(),
  shell: z.string().min(1).optional(),
});

const RecorderSchema = z.strictObject({ path: z.string().min(1).optional() }).default({});

function webhookSchema(adapter: keyof typeof DEFAULT_WEBHOOKS) {
  const defaults = DEFAULT_WEBHOOKS[adapter];
  return z
    .strictObject({
      host: z.string().min(1).default(defaults.host),
      path: WebhookPathSchema.default(defaults.path),
      port: z.number().int().min(0).max(65_535).default(defaults.port),
      publicUrl: (adapter === "msteams" ? HttpsUrlSchema : HttpUrlSchema).optional(),
    })
    .default(defaults);
}

const SlackConfigSchema = z.strictObject({
  recorder: RecorderSchema,
  signingSecret: NonBlankSecretSchema.optional(),
  webhook: webhookSchema("slack"),
});

const DiscordConfigSchema = z.strictObject({
  applicationId: z.string().min(1).optional(),
  botToken: z.string().min(1).optional(),
  gatewayDurationMs: TimerMsSchema.min(1000).default(180_000),
  mentionRoleIds: z.array(z.string().min(1)).optional(),
  publicKey: z.string().min(1).optional(),
  recorder: RecorderSchema,
  webhook: webhookSchema("discord"),
});

const WhatsAppConfigSchema = z.strictObject({
  accessToken: z.string().min(1).optional(),
  apiUrl: HttpUrlSchema.optional(),
  apiVersion: z.string().min(1).optional(),
  appSecret: z.string().min(1).optional(),
  phoneNumberId: z.string().min(1).optional(),
  recorder: RecorderSchema,
  userName: z.string().min(1).optional(),
  verifyToken: z.string().min(1).optional(),
  webhook: webhookSchema("whatsapp"),
});

const MsTeamsFederatedSchema = z.strictObject({
  clientAudience: z.string().min(1).optional(),
  clientId: z.string().min(1),
});

const MsTeamsConfigSchema = z.strictObject({
  apiUrl: HttpUrlSchema.optional(),
  appId: z.string().min(1).optional(),
  appPassword: z.string().min(1).optional(),
  appTenantId: z.string().min(1).optional(),
  appType: z.enum(["MultiTenant", "SingleTenant"]).optional(),
  dialogOpenTimeoutMs: TimerMsSchema.min(0).optional(),
  federated: MsTeamsFederatedSchema.optional(),
  recorder: RecorderSchema,
  userName: z.string().min(1).optional(),
  webhook: webhookSchema("msteams"),
});

const GoogleChatCredentialsSchema = z
  .object({
    client_email: z.string().min(1),
    private_key: z.string().min(1),
    project_id: z.string().min(1).optional(),
  })
  .passthrough();

const GoogleChatConfigSchema = z
  .strictObject({
    apiUrl: HttpUrlSchema.optional(),
    credentials: GoogleChatCredentialsSchema.optional(),
    disableSignatureVerification: z.boolean().optional(),
    endpointUrl: HttpUrlSchema.optional(),
    googleChatProjectNumber: z.string().min(1).optional(),
    impersonateUser: z.string().min(1).optional(),
    pubsubAudience: z.string().min(1).optional(),
    pubsubServiceAccountEmail: z.string().min(1).optional(),
    pubsubTopic: z.string().min(1).optional(),
    recorder: RecorderSchema,
    useApplicationDefaultCredentials: z.boolean().optional(),
    userName: z.string().min(1).optional(),
    webhook: webhookSchema("googlechat"),
  })
  .superRefine((value, ctx) => {
    if (
      value.pubsubAudience &&
      !value.disableSignatureVerification &&
      !value.pubsubServiceAccountEmail &&
      !value.credentials?.client_email
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "pubsubAudience requires a Pub/Sub service-account identity",
        path: ["pubsubAudience"],
      });
    }
  });

const TelegramLongPollingSchema = z.strictObject({
  allowedUpdates: z.array(z.string().min(1)).optional(),
  deleteWebhook: z.boolean().optional(),
  dropPendingUpdates: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
  retryDelayMs: TimerMsSchema.min(0).optional(),
  timeout: z.number().int().min(0).optional(),
});

const TelegramConfigSchema = z.strictObject({
  apiUrl: HttpUrlSchema.optional(),
  botToken: z.string().min(1).optional(),
  longPolling: TelegramLongPollingSchema.optional(),
  mode: z.enum(["auto", "polling", "webhook"]).default("auto"),
  recorder: RecorderSchema,
  secretToken: z
    .string()
    .regex(
      /^[A-Za-z0-9_-]{1,256}(?![\s\S])/u,
      "Telegram secretToken must use 1-256 letters, digits, underscores, or hyphens",
    )
    .optional(),
  userName: z.string().min(1).optional(),
  webhook: webhookSchema("telegram"),
});

const FeishuConfigSchema = z.strictObject({
  appId: z.string().min(1).optional(),
  appSecret: z.string().min(1).optional(),
  encryptKey: NonBlankSecretSchema.optional(),
  recorder: RecorderSchema,
  userName: z.string().min(1).optional(),
  verificationToken: NonBlankSecretSchema.optional(),
  webhook: webhookSchema("feishu"),
});

const MattermostWebsocketSchema = z.strictObject({
  enabled: z.boolean().optional(),
  maxReconnectDelayMs: TimerMsSchema.min(0).optional(),
  reconnectDelayMs: TimerMsSchema.min(0).optional(),
});

const MattermostConfigSchema = z.strictObject({
  baseUrl: HttpUrlSchema.optional(),
  botToken: z.string().min(1).optional(),
  callbackUrl: HttpUrlSchema.optional(),
  recorder: RecorderSchema,
  userName: z.string().min(1).optional(),
  webhook: webhookSchema("mattermost"),
  webhookToken: z
    .string()
    .min(1)
    .refine((value) => value.trim().length > 0, "webhookToken must not be blank")
    .optional(),
  websocket: MattermostWebsocketSchema.optional(),
});

const ZaloConfigSchema = z.strictObject({
  botToken: HeaderValueSchema.optional(),
  recorder: RecorderSchema,
  userName: z.string().min(1).optional(),
  webhook: webhookSchema("zalo"),
  webhookSecret: HeaderValueSchema.optional(),
});

const MatrixAccessTokenAuthSchema = z.strictObject({
  accessToken: z.string().min(1),
  type: z.literal("accessToken"),
  userID: z.string().min(1).optional(),
});

const MatrixPasswordAuthSchema = z.strictObject({
  password: z.string().min(1),
  type: z.literal("password"),
  userID: z.string().min(1).optional(),
  username: z.string().min(1),
});

const MatrixConfigSchema = z.strictObject({
  auth: z.union([MatrixAccessTokenAuthSchema, MatrixPasswordAuthSchema]).optional(),
  baseURL: HttpUrlSchema.optional(),
  commandPrefix: z.string().min(1).optional(),
  recorder: RecorderSchema,
  recoveryKey: z.string().min(1).optional(),
  roomAllowlist: z.array(z.string().min(1)).optional(),
  webhook: webhookSchema("matrix"),
});

const IMessageConfigSchema = z.strictObject({
  apiKey: z.string().min(1).optional(),
  gatewayDurationMs: TimerMsSchema.min(1000).default(180_000),
  local: z.boolean().optional(),
  recorder: RecorderSchema,
  serverUrl: HttpUrlSchema.optional(),
  webhook: webhookSchema("imessage"),
});

export const ProviderConfigSchema = z
  .strictObject({
    adapter: z.enum(BUILTIN_ADAPTERS),
    capabilities: z.array(z.enum(FIXTURE_MODES)).default(["probe", "send", "roundtrip", "agent"]),
    discord: DiscordConfigSchema.optional(),
    env: z.array(z.string().min(1)).default([]),
    feishu: FeishuConfigSchema.optional(),
    googlechat: GoogleChatConfigSchema.optional(),
    imessage: IMessageConfigSchema.optional(),
    loopback: LoopbackConfigSchema.optional(),
    matrix: MatrixConfigSchema.optional(),
    mattermost: MattermostConfigSchema.optional(),
    msteams: MsTeamsConfigSchema.optional(),
    notes: z.string().optional(),
    platform: z.enum(PROVIDER_PLATFORMS).optional(),
    slack: SlackConfigSchema.optional(),
    script: ScriptConfigSchema.optional(),
    status: z.enum(["active", "disabled", "planned"]).default("active"),
    telegram: TelegramConfigSchema.optional(),
    whatsapp: WhatsAppConfigSchema.optional(),
    zalo: ZaloConfigSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const platform = value.platform ?? inferProviderPlatform(value.adapter);

    for (const adapterConfigKey of BUILTIN_ADAPTERS) {
      if (adapterConfigKey === value.adapter || value[adapterConfigKey] === undefined) {
        continue;
      }

      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          value.adapter === "script"
            ? `script adapter cannot use ${adapterConfigKey} configuration; configure provider behavior through script.commands`
            : `${adapterConfigKey} configuration requires adapter=${adapterConfigKey}, got adapter=${value.adapter}`,
        path: [adapterConfigKey],
      });
    }

    if (value.adapter === "script" && !value.script) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "script adapter requires a script configuration",
        path: ["script"],
      });
    }

    if (value.adapter === "script" && !value.platform) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "script adapter requires platform",
        path: ["platform"],
      });
    }

    if (value.adapter === "script" && value.status === "active" && value.script) {
      const requiredCommands = new Set<"probe" | "send" | "waitForInbound">();
      for (const capability of value.capabilities) {
        if (capability === "probe") {
          requiredCommands.add("probe");
        }
        if (capability === "send" || capability === "roundtrip" || capability === "agent") {
          requiredCommands.add("send");
        }
        if (capability === "roundtrip" || capability === "agent") {
          requiredCommands.add("waitForInbound");
        }
      }

      for (const command of requiredCommands) {
        if (!value.script.commands[command]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `active script provider requires script.commands.${command} for its declared capabilities`,
            path: ["script", "commands", command],
          });
        }
      }
    }

    if (value.adapter !== "script" && platform !== value.adapter) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${value.adapter} adapter must use platform=${value.adapter}`,
        path: ["platform"],
      });
    }
  })
  .transform((value) => ({
    ...value,
    platform: value.platform ?? inferProviderPlatform(value.adapter) ?? "loopback",
  }));

const FixtureSchema = z
  .strictObject({
    accountId: z.string().min(1).optional(),
    env: z.array(z.string().min(1)).default([]),
    id: z.string().min(1).refine(isValidNonceFixtureId, NONCE_FIXTURE_ID_ERROR),
    inboundMatch: InboundMatchSchema.default({
      author: "assistant",
      nonce: "contains",
      strategy: "contains",
    }),
    mode: z.enum(FIXTURE_MODES),
    notes: z.string().optional(),
    provider: z.string().min(1),
    retries: z.number().int().min(0).max(MAX_FIXTURE_RETRIES).default(0),
    tags: z.array(z.string().min(1)).default([]),
    target: TargetSchema,
    timeoutMs: TimerMsSchema.min(100).default(30_000),
  })
  .superRefine((value, ctx) => {
    const validationIssue = fixtureModeValidationIssue(value);
    if (validationIssue) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: validationIssue.message,
        path: validationIssue.path,
      });
    }
  });

const MANIFEST_EXTENSION_KEY_PATTERN = /^x-[a-z0-9][a-z0-9._-]*$/u;

function omitManifestExtensions(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return value;
  }

  const entries = Object.entries(value);
  const manifestEntries = entries.filter(([key]) => !MANIFEST_EXTENSION_KEY_PATTERN.test(key));
  return manifestEntries.length === entries.length ? value : Object.fromEntries(manifestEntries);
}

const StrictManifestSchema = z
  .strictObject({
    configVersion: z.literal(1).default(1),
    fixtures: z.array(FixtureSchema).default([]),
    providers: z.record(z.string().min(1), ProviderConfigSchema).default({}),
    userName: z.string().min(1).default("crabline"),
  })
  .superRefine((manifest, ctx) => {
    for (const [providerId, provider] of Object.entries(manifest.providers)) {
      if (provider.adapter !== "matrix" && provider.adapter !== "imessage") {
        continue;
      }
      const webhook = provider[provider.adapter]?.webhook;
      if (webhook?.publicUrl || (webhook && !isLoopbackHost(webhook.host))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${provider.adapter} provider ${providerId} does not support external webhook ingress`,
          path: ["providers", providerId, provider.adapter, "webhook"],
        });
      }
    }

    const seenFixtureIds = new Set<string>();
    for (const [index, fixture] of manifest.fixtures.entries()) {
      if (seenFixtureIds.has(fixture.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate fixture id: ${fixture.id}`,
          path: ["fixtures", index, "id"],
        });
      }
      seenFixtureIds.add(fixture.id);

      if (!Object.hasOwn(manifest.providers, fixture.provider)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `fixture ${fixture.id} references unknown provider ${fixture.provider}`,
          path: ["fixtures", index, "provider"],
        });
        continue;
      }

      const provider = manifest.providers[fixture.provider]!;
      if (!provider.capabilities.includes(fixture.mode)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `fixture ${fixture.id} uses mode ${fixture.mode}, but provider ${fixture.provider} declares capabilities ${provider.capabilities.join(", ") || "(none)"}`,
          path: ["fixtures", index, "mode"],
        });
      }
    }
  });

export const ManifestSchema = z.preprocess(omitManifestExtensions, StrictManifestSchema);

export type BuiltinAdapterId = BuiltinAdapterName;
export type FixtureDefinition = z.infer<typeof FixtureSchema>;
export type FixtureMode = (typeof FIXTURE_MODES)[number];
export type InboundAuthor = (typeof INBOUND_AUTHORS)[number];
export type ManifestDefinition = z.infer<typeof ManifestSchema>;
export type ProviderConfig = z.infer<typeof ProviderConfigSchema>;
export type ProviderPlatform = ProviderPlatformName;
