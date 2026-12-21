import fs from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { BUILTIN_ADAPTERS, ManifestSchema } from "../src/config/schema.js";
import { CRABLINE_SERVER_CHANNELS } from "../src/servers/index.js";
import { OPENCLAW_SUPPORT_CATALOG } from "../src/providers/catalog.js";

type WebhookDefaults = { path: string; port: number };

function schemaWebhookDefaults(adapter: (typeof BUILTIN_ADAPTERS)[number]): WebhookDefaults {
  const manifest = ManifestSchema.parse({
    fixtures: [],
    providers: { provider: { adapter, [adapter]: {} } },
  });
  const provider = manifest.providers.provider as unknown as Record<string, unknown>;
  const adapterConfig = provider[adapter] as { webhook?: WebhookDefaults } | undefined;
  if (!adapterConfig?.webhook) {
    throw new Error(`Adapter ${adapter} does not define webhook defaults.`);
  }
  return { path: adapterConfig.webhook.path, port: adapterConfig.webhook.port };
}

describe("channel setup contracts", () => {
  it("ships a schema-valid example covering every built-in adapter", async () => {
    const manifest = ManifestSchema.parse(
      parse(await fs.readFile("fixtures/examples/crabline.example.yaml", "utf8")),
    );
    const exampleAdapters = Object.values(manifest.providers)
      .map((provider) => provider.adapter)
      .toSorted();
    const builtinAdapters = BUILTIN_ADAPTERS.filter((adapter) => adapter !== "script").toSorted();

    expect(exampleAdapters).toEqual(builtinAdapters);

    const targetId = manifest.fixtures.find((fixture) => fixture.provider === "mattermost")?.target
      .id;
    expect(targetId).toMatch(/^[a-z0-9]{26}$/u);
    expect(manifest.fixtures.find((fixture) => fixture.provider === "imessage")?.target.id).toBe(
      "iMessage;-;chat-guid",
    );
  });

  it("keeps documented support lists synchronized with schema and catalog", async () => {
    const [readme, channelSetup, exampleText] = await Promise.all([
      fs.readFile("README.md", "utf8"),
      fs.readFile("docs/channel-setup.md", "utf8"),
      fs.readFile("fixtures/examples/crabline.example.yaml", "utf8"),
    ]);
    const readmeBuiltinSection = readme.slice(
      readme.indexOf("The built-in providers are:"),
      readme.indexOf("The `script` adapter"),
    );
    const documentedBuiltinAdapters = Array.from(
      readmeBuiltinSection.matchAll(/^- `([^`]+)`$/gmu),
      (match) => match[1],
    ).toSorted();
    const documentedCatalog = Array.from(
      channelSetup.matchAll(/^\| `([^`]+)`\s+\| `(ready|bridge)`\s+\|$/gmu),
      (match) => ({ platform: match[1]!, status: match[2]! }),
    ).toSorted((left, right) => left.platform.localeCompare(right.platform));
    const expectedCatalog = OPENCLAW_SUPPORT_CATALOG.map(({ platform, status }) => ({
      platform,
      status,
    })).toSorted((left, right) => left.platform.localeCompare(right.platform));
    const documentedWebhooks = new Map(
      Array.from(
        channelSetup.matchAll(/^\| `([^`]+)`\s+\| `([^`]+)`\s+\| `([0-9]+)`\s+\|$/gmu),
        (match) => [match[1]!, { path: match[2]!, port: Number(match[3]) }] as const,
      ),
    );
    const example = ManifestSchema.parse(parse(exampleText));
    const webhookAdapters = BUILTIN_ADAPTERS.filter(
      (adapter) => adapter !== "loopback" && adapter !== "script",
    );

    expect(documentedBuiltinAdapters).toEqual(
      BUILTIN_ADAPTERS.filter((adapter) => adapter !== "script").toSorted(),
    );
    expect(documentedCatalog).toEqual(expectedCatalog);
    expect([...documentedWebhooks.keys()].toSorted()).toEqual(webhookAdapters.toSorted());
    for (const adapter of webhookAdapters) {
      const defaults = schemaWebhookDefaults(adapter);
      expect(documentedWebhooks.get(adapter)).toEqual(defaults);
      const provider = example.providers[adapter] as unknown as Record<string, unknown>;
      const config = provider[adapter] as { webhook?: WebhookDefaults };
      expect(config.webhook).toMatchObject(defaults);
    }
  });

  it("links every serve channel and resolves all setup guide anchors", async () => {
    const [readme, setup] = await Promise.all([
      fs.readFile("README.md", "utf8"),
      fs.readFile("docs/channel-setup.md", "utf8"),
    ]);
    const links = [...readme.matchAll(/^\| \[(\w+)\]\(docs\/channel-setup\.md#([\w-]+)\)/gmu)];
    expect(links.map((match) => match[1]?.toLowerCase()).toSorted()).toEqual(
      CRABLINE_SERVER_CHANNELS.toSorted(),
    );
    const headings = [...setup.matchAll(/^#{2,3} (.+)$/gmu)].map((match) =>
      match[1]?.toLowerCase().replaceAll(/[()]/gu, "").replaceAll(" ", "-"),
    );
    const anchors = [...readme.matchAll(/\]\(docs\/channel-setup\.md#([\w-]+)\)/gu)].map(
      (match) => match[1],
    );
    expect(anchors).toContain("target-ids");
    expect(anchors).toContain("webhook-payload");
    for (const anchor of anchors) {
      expect(headings).toContain(anchor);
    }
  });

  it("documents native target and admin-ingress identifiers", async () => {
    const channelSetup = await fs.readFile("docs/channel-setup.md", "utf8");
    const targets = channelSetup.split("## Target IDs")[1]?.split("\n## ")[0];
    expect(targets).toContain("`U1234567890`");
    expect(targets).toContain("`iMessage;-;chat-guid`");
    expect(targets).toContain("`$eventid:matrix.org`");
    expect(targets).toContain("contain 5-32 letters");
    expect(targets).toContain("do not support `threadId` targets");
    expect(targets).toContain("exactly 26 lowercase alphanumeric");
    expect(targets).toContain("`a:opaque-conversation-id`");
    expect(channelSetup).toContain("optional `senderName`, `roomName`, `direct`, and `threadId`");
    expect(channelSetup).toContain("`/crabline/zalo/inbound`");
    expect(channelSetup).toContain("`X-Crabline-Admin-Token`");
    const matrixSection = channelSetup.slice(
      channelSetup.indexOf("### Matrix"),
      channelSetup.indexOf("### Slack"),
    );
    expect(matrixSection).toContain("`endpoints.adminInboundUrl`");
    expect(matrixSection).toContain("`adminToken`");
    expect(matrixSection).toContain("`X-Crabline-Admin-Token`");
  });

  it("documents ready-file protections and Mattermost ingress authentication", async () => {
    const [readme, channelSetup] = await Promise.all([
      fs.readFile("README.md", "utf8"),
      fs.readFile("docs/channel-setup.md", "utf8"),
    ]);

    for (const document of [readme, channelSetup]) {
      expect(document).toContain("generated provider and admin credentials");
      expect(document).toContain("POSIX mode `0600`");
      expect(document).toContain("Exclude ready files from version control and CI artifact");
      expect(document).toContain("delete them after use");
    }
    expect(channelSetup).toContain("Mattermost `webhookToken` or `MATTERMOST_TOKEN`");
    expect(channelSetup).toContain("Externally reachable callbacks require this token");
    expect(channelSetup).toContain("an HTTPS\n  `webhook.publicUrl`");
  });
});
