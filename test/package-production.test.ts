import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { build } from "rolldown";
import { describe, expect, expectTypeOf, it } from "vitest";
import { parse } from "yaml";
import type {
  CrablineServerManifest,
  OpenClawCrablineAgentDelivery,
  OpenClawCrablineGatewayBinding,
  OpenClawCrablineInbound,
  OpenClawCrablineInboundInput,
  OpenClawCrablineOutboundMessage,
  OpenClawCrablineOutboundObservation,
  StartedOpenClawCrablineAdapter,
} from "../src/index.js";

const execFileAsync = promisify(execFile);
const DEV_ONLY_RUNTIME_PACKAGES = ["@larksuiteoapi/node-sdk", "baileys", "baileys-legacy"] as const;
type ReleasedStartedOpenClawCrablineAdapter = OpenClawCrablineGatewayBinding & {
  close(): Promise<void>;
  createAgentDelivery(params: { target: string }): OpenClawCrablineAgentDelivery;
  createInbound(params: { input: OpenClawCrablineInboundInput }): OpenClawCrablineInbound;
  createOutboundObservation(params: { event: unknown }): OpenClawCrablineOutboundObservation | null;
  createOutboundFromRecorderEvent(params: {
    event: unknown;
    targetByProviderTarget: ReadonlyMap<string, string>;
  }): OpenClawCrablineOutboundMessage | null;
  manifest: CrablineServerManifest;
  probe(): Promise<unknown>;
};
const PUBLIC_RUNTIME_EXPORTS = [
  "BUILTIN_ADAPTERS",
  "CRABLINE_SERVER_CHANNELS",
  "FIXTURE_MODES",
  "INBOUND_AUTHORS",
  "INBOUND_NONCE_MODES",
  "INBOUND_STRATEGIES",
  "ManifestSchema",
  "OPENCLAW_CRABLINE_ARTIFACT_POINTER_PATH",
  "OPENCLAW_CRABLINE_ARTIFACT_STORE_DIRECTORY",
  "OPENCLAW_CRABLINE_CHANNEL_CAPABILITY_MATRIX_PATH",
  "OPENCLAW_CRABLINE_DEFAULT_CHANNEL",
  "OPENCLAW_CRABLINE_MANIFEST_PATH",
  "OPENCLAW_CRABLINE_PROVIDER_READINESS_PATH",
  "OPENCLAW_SUPPORT_CATALOG",
  "PROVIDER_PLATFORMS",
  "ProviderConfigSchema",
  "createOpenClawCrablineAgentDelivery",
  "createOpenClawCrablineChannelReportNotes",
  "createOpenClawCrablineInbound",
  "createOpenClawCrablineOutboundFromRecorderEvent",
  "createOpenClawCrablineOutboundObservation",
  "createOpenClawCrablineProviderBinding",
  "createRegistry",
  "isCrablineServerChannel",
  "probeOpenClawCrablineProvider",
  "resolveOpenClawCrablineChannel",
  "resolveOpenClawCrablineChannelDriverSelection",
  "resolveTelegramAdapterConfig",
  "resolveWhatsAppAdapterConfig",
  "runOpenClawCrablineProviderReadiness",
  "startCrablineServer",
  "startDiscordServer",
  "startFeishuServer",
  "startGooglePlanServer",
  "startMatrixServer",
  "startMattermostServer",
  "startOpenClawCrablineAdapter",
  "startSignalServer",
  "startSlackServer",
  "startTelegramServer",
  "startWhatsAppServer",
  "startZaloServer",
] as const;
const PUBLIC_TYPE_EXPORTS = [
  "BuiltinAdapterId",
  "CatalogEntry",
  "CrablineServerChannel",
  "CrablineServerManifest",
  "DiscordServerManifest",
  "FeishuServerManifest",
  "FixtureDefinition",
  "FixtureMode",
  "InboundEnvelope",
  "ManifestDefinition",
  "MattermostServerManifest",
  "MatrixServerManifest",
  "NormalizedTarget",
  "OpenClawCrablineAgentDelivery",
  "OpenClawCrablineChannelDriverSelection",
  "OpenClawCrablineConversation",
  "OpenClawCrablineCorrelatedAgentDelivery",
  "OpenClawCrablineGatewayBinding",
  "OpenClawCrablineInbound",
  "OpenClawCrablineInboundInput",
  "OpenClawCrablineOutboundMessage",
  "OpenClawCrablineOutboundObservation",
  "OpenClawCrablineProviderReadinessResult",
  "ProbeResult",
  "ProviderAdapter",
  "ProviderConfig",
  "ProviderContext",
  "ProviderPlatform",
  "ProviderSupportStatus",
  "Registry",
  "SendContext",
  "SendResult",
  "ServerEventObserver",
  "ServerRequestEvent",
  "SignalServerManifest",
  "SlackServerManifest",
  "StartedCrablineServer",
  "StartedDiscordServer",
  "StartedFeishuServer",
  "StartedMattermostServer",
  "StartedMatrixServer",
  "StartedOpenClawCrablineAdapter",
  "StartedOpenClawCrablineCorrelatedAdapter",
  "StartedSignalServer",
  "StartedSlackServer",
  "StartDiscordServerParams",
  "StartFeishuServerParams",
  "StartedTelegramServer",
  "StartedWhatsAppServer",
  "StartedZaloServer",
  "StartCrablineServerParams",
  "StartMattermostServerParams",
  "StartMatrixServerParams",
  "StartOpenClawCrablineAdapterParams",
  "StartSignalServerParams",
  "StartSlackServerParams",
  "StartTelegramServerParams",
  "StartWhatsAppServerParams",
  "StartZaloServerParams",
  "TelegramServerManifest",
  "WaitContext",
  "WatchContext",
  "WhatsAppBaileysMessage",
  "WhatsAppServerManifest",
  "ZaloServerManifest",
] as const;
const IMPORT_PATTERNS = DEV_ONLY_RUNTIME_PACKAGES.map(
  (packageName) =>
    new RegExp(
      String.raw`(?:from\s+["']${escapeRegex(packageName)}["']|import\(\s*["']${escapeRegex(packageName)}["']\s*\)|require\(\s*["']${escapeRegex(packageName)}["']\s*\))`,
      "u",
    ),
);
const OBSOLETE_SERVER_DECLARATION_PATTERN = new RegExp(
  [
    ["fake", "provider"].join("[-_ ]?"),
    ["fake", "server"].join("[-_ ]?"),
    ["channel", "driver", "smoke"].join("[^A-Za-z0-9]*"),
  ].join("|"),
  "iu",
);

describe("production package", () => {
  it("keeps the released started-adapter shape source-compatible", () => {
    expectTypeOf<ReleasedStartedOpenClawCrablineAdapter>().toExtend<StartedOpenClawCrablineAdapter>();
  });

  it("builds distributable output before running package verification", async () => {
    const pkg = JSON.parse(await fs.readFile("package.json", "utf8")) as {
      scripts?: Record<string, string>;
    };
    const verifySteps = pkg.scripts?.verify?.split(" && ") ?? [];

    expect(verifySteps).toContain("pnpm build");
    expect(verifySteps.indexOf("pnpm build")).toBeLessThan(
      verifySteps.indexOf("pnpm test:coverage"),
    );
  });

  it("ships its public entry points and CLI without dev-only dependencies", async () => {
    const root = process.cwd();
    const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8")) as {
      bin?: Record<string, string>;
      bundleDependencies?: string[];
      bundledDependencies?: string[];
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      exports?: Record<string, unknown>;
      main?: string;
      optionalDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      files?: string[];
      types?: string;
      version?: string;
    };

    expect(pkg.dependencies?.["@types/node"]).toBeDefined();
    expect(pkg.dependencies?.libsignal).toBe("6.0.1");
    expect(pkg.devDependencies?.["@types/node"]).toBeUndefined();
    expect(pkg.exports).toEqual({
      ".": {
        types: "./dist/src/index.d.ts",
        import: "./dist/src/index.js",
      },
    });
    expect(pkg.files).toEqual([
      "assets/crabline-banner.svg",
      "dist/src",
      "README.md",
      "docs/channel-setup.md",
      "fixtures/examples/crabline.example.yaml",
    ]);

    for (const packageName of DEV_ONLY_RUNTIME_PACKAGES) {
      expect(pkg.dependencies?.[packageName]).toBeUndefined();
      expect(pkg.optionalDependencies?.[packageName]).toBeUndefined();
      expect(pkg.peerDependencies?.[packageName]).toBeUndefined();
      expect(pkg.bundleDependencies ?? []).not.toContain(packageName);
      expect(pkg.bundledDependencies ?? []).not.toContain(packageName);
      expect(pkg.devDependencies?.[packageName]).toBeDefined();
    }

    const pack = await npmPackDryRun(root);
    const files = pack.files.map((file) => file.path);
    const cliPath = pkg.bin?.crabline?.replace(/^\.\//u, "");
    const mainPath = pkg.main?.replace(/^\.\//u, "");
    const typesPath = pkg.types?.replace(/^\.\//u, "");

    expect(cliPath).toBe("dist/src/bin/crabline.js");
    expect(mainPath).toBeDefined();
    expect(typesPath).toBeDefined();
    expect(files).toContain("package.json");
    expect(files).toContain(cliPath);
    expect(files).toContain(mainPath);
    expect(files).toContain(typesPath);
    expect(files).toContain("assets/crabline-banner.svg");
    expect(files).toContain("README.md");
    expect(files).toContain("docs/channel-setup.md");
    expect(files).toContain("fixtures/examples/crabline.example.yaml");
    expect(files).not.toContain("fixtures/examples/openclaw-bridge.yaml");
    expect(files).toContain("LICENSE");
    expect(files.some((file) => file.startsWith("node_modules/"))).toBe(false);
    expect(files.some((file) => file.startsWith("test/"))).toBe(false);
    expect(files.some((file) => /(^|\/)baileys(?:-legacy)?(\/|$)/u.test(file))).toBe(false);

    const packedFixtures = files.filter(
      (file) => file.startsWith("fixtures/") && /\.ya?ml$/u.test(file),
    );
    expect(packedFixtures).toEqual(["fixtures/examples/crabline.example.yaml"]);
    for (const fixturePath of packedFixtures) {
      const fixture = parse(await fs.readFile(path.join(root, fixturePath), "utf8")) as {
        providers?: Record<string, { adapter?: string }>;
      };
      expect(
        Object.entries(fixture.providers ?? {})
          .filter(([, provider]) => provider.adapter === "script")
          .map(([providerId]) => providerId),
        `${fixturePath} must not depend on unpackaged script commands`,
      ).toEqual([]);
    }

    const cliContents = await fs.readFile(path.join(root, cliPath!), "utf8");
    expect(cliContents).toMatch(/^#!\/usr\/bin\/env node\r?\n/u);
    const { stdout: cliHelp } = await execFileAsync(process.execPath, [
      path.join(root, cliPath!),
      "--help",
    ]);
    expect(cliHelp).toContain("Usage: crabline");

    const runtimeFiles = files.filter((file) => file.startsWith("dist/") && file.endsWith(".js"));
    await Promise.all(
      runtimeFiles.map(async (file) => {
        const contents = await fs.readFile(path.join(root, file), "utf8");
        for (const pattern of IMPORT_PATTERNS) {
          expect(contents, `${file} imports a dev-only runtime package`).not.toMatch(pattern);
        }
      }),
    );
    const installRoot = await fs.mkdtemp(path.join(os.tmpdir(), "crabline-production-install-"));
    const packDirectory = path.join(installRoot, "pack");
    const consumerDirectory = path.join(installRoot, "consumer");
    try {
      await Promise.all([
        fs.mkdir(packDirectory, { recursive: true }),
        fs.mkdir(consumerDirectory, { recursive: true }),
      ]);
      const packed = await npmPack(root, packDirectory);
      const tarballPath = path.join(packDirectory, packed.filename);
      await fs.writeFile(
        path.join(consumerDirectory, "package.json"),
        JSON.stringify({ name: "crabline-production-consumer", private: true, type: "module" }),
      );
      await execNpm(
        [
          "install",
          "--ignore-scripts",
          "--no-audit",
          "--no-fund",
          "--no-package-lock",
          "--omit=dev",
          tarballPath,
        ],
        {
          cwd: consumerDirectory,
          maxBuffer: 10 * 1024 * 1024,
        },
      );

      const installedRoot = path.join(consumerDirectory, "node_modules", "@openclaw", "crabline");
      const installedPackage = JSON.parse(
        await fs.readFile(path.join(installedRoot, "package.json"), "utf8"),
      ) as typeof pkg;
      expect(installedPackage.version).toBe(pkg.version);
      expect(installedPackage.exports).toEqual(pkg.exports);
      const installedCli = path.join(installedRoot, cliPath!);
      const { stdout: installedVersion, stderr: installedVersionError } = await execFileAsync(
        process.execPath,
        [installedCli, "--version"],
        { cwd: consumerDirectory },
      );
      expect(installedVersion).toBe(`${pkg.version}\n`);
      expect(installedVersionError).toBe("");
      for (const packageName of DEV_ONLY_RUNTIME_PACKAGES) {
        await expect(
          fs.stat(path.join(consumerDirectory, "node_modules", packageName)),
        ).rejects.toMatchObject({ code: "ENOENT" });
      }

      const { stdout: importOutput } = await execFileAsync(
        process.execPath,
        [
          "--disallow-code-generation-from-strings",
          "--input-type=module",
          "--eval",
          `
          import assert from "node:assert/strict";
          const pkg = await import("@openclaw/crabline");
          const { decodeFeishuFrame, encodeFeishuFrame } = await import(
            new URL("./servers/feishu-wire.js", import.meta.resolve("@openclaw/crabline"))
          );
          const frame = { SeqID: "0", LogID: "0", service: 0, method: 0, headers: [] };
          assert.deepEqual(decodeFeishuFrame(Buffer.from("0800100018002000", "hex")), frame);
          assert.equal(Buffer.from(encodeFeishuFrame(frame)).toString("hex"), "0800100018002000");
          const full = { ...frame, SeqID: "18446744073709551615", LogID: "9007199254740993",
            headers: [{ key: "type", value: "event" }], payloadEncoding: "json",
            payloadType: "event", payload: Buffer.from("消息"), LogIDNew: "log-id" };
          assert.deepEqual(decodeFeishuFrame(encodeFeishuFrame(full)), full);
          for (const hex of ["100018002000", "080018002000", "080010002000", "080010001800",
            "08001000180020002a03120178", "08001000180020002a030a0178"]) {
            assert.throws(() => decodeFeishuFrame(Buffer.from(hex, "hex")), /missing required/);
          }
          console.log(JSON.stringify(Object.keys(pkg).sort()));
          `,
        ],
        { cwd: consumerDirectory },
      );
      expect(JSON.parse(importOutput) as string[]).toEqual(PUBLIC_RUNTIME_EXPORTS);

      const { stdout: callbackOutput } = await execFileAsync(
        process.execPath,
        [
          "--input-type=module",
          "--eval",
          `
          import assert from "node:assert/strict";
          import { createHmac } from "node:crypto";
          import { createServer } from "node:http";
          import { startOpenClawCrablineAdapter } from "@openclaw/crabline";
          const adapter = await startOpenClawCrablineAdapter({ channel: "slack" });
          const controller = new AbortController();
          const errors = [];
          let deliver;
          const delivered = new Promise(resolve => { deliver = resolve; });
          const receiver = createServer(async (request, response) => {
            const chunks = [];
            for await (const chunk of request) chunks.push(Buffer.from(chunk));
            const body = Buffer.concat(chunks).toString("utf8");
            response.end();
            deliver({ body, headers: request.headers, path: request.url });
          });
          try {
            await new Promise(resolve => receiver.listen(0, "127.0.0.1", resolve));
            const address = receiver.address();
            assert(address && typeof address === "object");
            assert.equal(typeof adapter.bindGateway, "function");
            await adapter.bindGateway({
              baseUrl: "http://127.0.0.1:" + address.port,
              cfg: { channels: { slack: { accounts: { default: { webhookPath: "/installed/callback" } } } } },
              signal: controller.signal,
            });
            const inbound = adapter.createInbound({ input: {
              conversation: { id: "D1234567890", kind: "direct" },
              senderId: "U1234567890", text: "installed public callback",
            } });
            const response = await fetch(inbound.providerUrl, {
              method: "POST", headers: inbound.providerHeaders,
              body: JSON.stringify(inbound.providerBody),
            });
            assert.equal(response.status, 200);
            assert.equal((await response.json()).ok, true);
            const event = await delivered;
            assert.equal(event.path, "/installed/callback");
            assert.equal(JSON.parse(event.body).event.text, "installed public callback");
            const timestamp = event.headers["x-slack-request-timestamp"];
            const signature = "v0=" + createHmac("sha256", adapter.manifest.signingSecret)
              .update("v0:" + timestamp + ":" + event.body).digest("hex");
            assert.equal(event.headers["x-slack-signature"], signature);
            console.log(JSON.stringify({ callback: "signed", path: event.path }));
          } catch (error) {
            errors.push(error);
          } finally {
            controller.abort();
            for (const close of [
              () => adapter.close(),
              () => new Promise((resolve, reject) => receiver.close(error => error ? reject(error) : resolve())),
            ]) {
              try { await close(); } catch (error) { errors.push(error); }
            }
          }
          if (errors.length) throw new AggregateError(errors, "Installed callback consumer failed");
        `,
        ],
        { cwd: consumerDirectory, timeout: 20_000 },
      );
      expect(JSON.parse(callbackOutput)).toEqual({
        callback: "signed",
        path: "/installed/callback",
      });

      const declarationFiles = files.filter(
        (file) => file.startsWith("dist/src/") && file.endsWith(".d.ts"),
      );
      expect(declarationFiles).not.toEqual([]);
      await Promise.all(
        declarationFiles.map(async (file) => {
          const contents = await fs.readFile(path.join(root, file), "utf8");
          expect(contents, `${file} contains an obsolete server declaration`).not.toMatch(
            OBSOLETE_SERVER_DECLARATION_PATTERN,
          );
        }),
      );

      await fs.writeFile(
        path.join(consumerDirectory, "consumer.ts"),
        [
          'import { startCrablineServer, startWhatsAppServer } from "@openclaw/crabline";',
          `import type { ${PUBLIC_TYPE_EXPORTS.join(", ")} } from "@openclaw/crabline";`,
          "const start: typeof startCrablineServer = startCrablineServer;",
          `type PublicTypes = [${PUBLIC_TYPE_EXPORTS.join(", ")}];`,
          "declare const publicTypes: PublicTypes;",
          "declare const adapter: StartedOpenClawCrablineAdapter;",
          "declare const slack: StartedSlackServer;",
          "declare const server: StartedCrablineServer;",
          "declare const manifest: WhatsAppServerManifest;",
          "const legacy: StartedWhatsAppServer = { manifest, close: async () => {} };",
          "const direct = await startWhatsAppServer({ baileysNoiseRoot: 'local' });",
          "const routed = await startCrablineServer({ channel: 'whatsapp' });",
          "const urls: string[] = [direct.baileysSocketOptions.waWebSocketUrl, routed.baileysSocketOptions.waWebSocketUrl];",
          "void legacy; void urls;",
          "const signal = new AbortController().signal;",
          "const context = { baseUrl: 'http://127.0.0.1:2468', cfg: {}, signal };",
          "const optionalBinding: Promise<void> | undefined = adapter.bindGateway?.(context);",
          "const nativeBinding: Promise<void> = slack.setEventsRequestUrl({ url: context.baseUrl, signal });",
          "const optionalNativeBinding: Promise<void> | undefined = server.setEventsRequestUrl?.({ url: context.baseUrl, signal });",
          "void optionalBinding; void nativeBinding; void optionalNativeBinding;",
          "void start;",
          "void publicTypes;",
          "",
        ].join("\n"),
      );
      await execFileAsync(
        path.join(root, "node_modules", ".bin", process.platform === "win32" ? "tsc6.cmd" : "tsc6"),
        [
          "--noEmit",
          "--module",
          "NodeNext",
          "--moduleResolution",
          "NodeNext",
          "--target",
          "ES2022",
          "--types",
          "node",
          "--ignoreConfig",
          "consumer.ts",
        ],
        { cwd: consumerDirectory },
      );

      const cliShim = path.join(
        consumerDirectory,
        "node_modules",
        ".bin",
        process.platform === "win32" ? "crabline.cmd" : "crabline",
      );
      await expect(fs.stat(cliShim)).resolves.toBeDefined();
      const { stdout: installedCliHelp } =
        process.platform === "win32"
          ? await execFileAsync(
              process.env.ComSpec ?? "cmd.exe",
              ["/d", "/s", "/c", `"${cliShim}" --help`],
              { cwd: consumerDirectory },
            )
          : await execFileAsync(cliShim, ["--help"], { cwd: consumerDirectory });
      expect(installedCliHelp).toContain("Usage: crabline");
    } finally {
      await fs.rm(installRoot, { force: true, recursive: true });
    }
  }, 120_000);

  it("embeds source contents in published JavaScript source maps", async () => {
    const root = process.cwd();
    const pack = await npmPackDryRun(root);
    const sourceMaps = pack.files
      .map((file) => file.path)
      .filter((file) => file.startsWith("dist/") && file.endsWith(".js.map"));

    expect(sourceMaps).not.toEqual([]);
    await Promise.all(
      sourceMaps.map(async (file) => {
        const sourceMap = JSON.parse(await fs.readFile(path.join(root, file), "utf8")) as {
          sources?: unknown[];
          sourcesContent?: unknown[];
        };
        expect(sourceMap.sourcesContent, `${file} is missing inline source contents`).toHaveLength(
          sourceMap.sources?.length ?? 0,
        );
        expect(sourceMap.sourcesContent?.every((source) => typeof source === "string")).toBe(true);
      }),
    );
  }, 120_000);

  it("runs relocated isolated-pnpm bundles with the supported Zod floor and seven-day cooldown", async () => {
    const root = process.cwd();
    const { packageManager } = JSON.parse(
      await fs.readFile(path.join(root, "package.json"), "utf8"),
    ) as { packageManager: string };
    const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "crabline-bundled-consumer-"));
    const consumerDirectory = path.join(tempRoot, "consumer");
    const outputDirectory = path.join(tempRoot, "relocated");
    try {
      await fs.mkdir(consumerDirectory);
      const packed = await npmPack(root, tempRoot);
      await fs.writeFile(
        path.join(consumerDirectory, "package.json"),
        JSON.stringify({
          name: "crabline-bundled-consumer",
          private: true,
          type: "module",
          // Outside the repo, Corepack otherwise selects its default pnpm version.
          packageManager,
          dependencies: { zod: "4.4.3" },
        }),
      );
      await fs.writeFile(
        path.join(consumerDirectory, "pnpm-workspace.yaml"),
        "packages: ['.']\nnodeLinker: isolated\nhoist: false\nminimumReleaseAge: 10080\n",
      );
      await execPackageManager(
        "pnpm",
        ["add", "--ignore-scripts", "--save-prod", path.join(tempRoot, packed.filename)],
        { cwd: consumerDirectory, maxBuffer: 10 * 1024 * 1024 },
      );
      await expect(
        fs.stat(path.join(consumerDirectory, "node_modules", "curve25519-js")),
      ).rejects.toMatchObject({ code: "ENOENT" });
      const installedRoot = path.join(consumerDirectory, "node_modules", "@openclaw", "crabline");
      const requireCrabline = createRequire(path.join(installedRoot, "package.json"));
      const installedZod = JSON.parse(
        await fs.readFile(requireCrabline.resolve("zod/package.json"), "utf8"),
      ) as { version: string };
      expect(installedZod.version).toBe("4.4.3");
      const exampleManifest = parse(
        await fs.readFile(path.join(root, "fixtures/examples/crabline.example.yaml"), "utf8"),
      );
      await build({
        input: {
          index: path.join(installedRoot, "dist/src/index.js"),
          crypto: path.join(installedRoot, "dist/src/servers/whatsapp-wire/crypto.js"),
        },
        platform: "node",
        output: { dir: outputDirectory, format: "esm", entryFileNames: "[name].mjs" },
      });
      await fs.rm(consumerDirectory, { recursive: true, force: true });
      const { stdout } = await execFileAsync(
        process.execPath,
        [
          "--input-type=module",
          "--eval",
          [
            'import assert from "node:assert/strict";',
            'import * as pkg from "./index.mjs";',
            'import { Curve, createCurve } from "./crypto.mjs";',
            `pkg.ManifestSchema.parse(${JSON.stringify(exampleManifest)});`,
            'const privateKey = Buffer.from("77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a", "hex");',
            'const publicKey = Buffer.from("de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f", "hex");',
            'const unsupported = () => { throw Object.assign(new Error("unsupported"), { code: "ERR_OSSL_EVP_UNSUPPORTED" }); };',
            "const fallback = createCurve({ generateKeyPair: unsupported, sharedKey: unsupported });",
            "for (const curve of [Curve, fallback]) {",
            '  assert.equal(curve.sharedKey(privateKey, publicKey).toString("hex"), "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742");',
            "  assert.equal(curve.generateKeyPair().public.length, 32);",
            '  assert.equal(curve.sign(privateKey, Buffer.from("bundled consumer")).length, 64);',
            "}",
            "console.log(JSON.stringify(Object.keys(pkg).sort()));",
          ].join("\n"),
        ],
        { cwd: outputDirectory, env: { ...process.env, NODE_PATH: "" } },
      );
      expect(JSON.parse(stdout) as string[]).toEqual(PUBLIC_RUNTIME_EXPORTS);
    } finally {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  }, 120_000);

  it("uses portable cleanup scripts", async () => {
    const root = process.cwd();
    const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "crabline-package-scripts-"));

    try {
      await fs.writeFile(
        path.join(tempDir, "package.json"),
        JSON.stringify({
          private: true,
          scripts: {
            clean: pkg.scripts?.clean,
            prebuild: pkg.scripts?.prebuild,
          },
        }),
      );
      await Promise.all([
        fs.mkdir(path.join(tempDir, "coverage"), { recursive: true }),
        fs.mkdir(path.join(tempDir, "dist"), { recursive: true }),
      ]);

      await execNpm(["run", "prebuild"], { cwd: tempDir });
      await expect(fs.stat(path.join(tempDir, "dist"))).rejects.toMatchObject({ code: "ENOENT" });
      expect(await fs.stat(path.join(tempDir, "coverage"))).toBeDefined();

      await fs.mkdir(path.join(tempDir, "dist"), { recursive: true });
      await execNpm(["run", "clean"], { cwd: tempDir });
      await expect(fs.stat(path.join(tempDir, "dist"))).rejects.toMatchObject({ code: "ENOENT" });
      await expect(fs.stat(path.join(tempDir, "coverage"))).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      await fs.rm(tempDir, { force: true, recursive: true });
    }
  });

  it("keeps the published and development Node floors distinct", async () => {
    const pkg = JSON.parse(await fs.readFile("package.json", "utf8")) as {
      devEngines?: { runtime?: { name?: string; onFail?: string; version?: string } };
      engines?: { node?: string };
      packageManager?: string;
    };

    expect(pkg.engines?.node).toBe(">=22");
    expect(pkg.packageManager).toBe("pnpm@11.29.1");
    expect(pkg.devEngines?.runtime).toEqual({
      name: "node",
      onFail: "error",
      version: ">=22.13.0",
    });
  });

  it("lints repository tooling with the type-aware gate", async () => {
    const [pkgContents, tsconfigContents] = await Promise.all([
      fs.readFile("package.json", "utf8"),
      fs.readFile("tsconfig.test.json", "utf8"),
    ]);
    const pkg = JSON.parse(pkgContents) as { scripts?: Record<string, string> };
    const tsconfig = JSON.parse(tsconfigContents) as { include?: string[] };

    expect(pkg.scripts?.lint).toBe(
      "pnpm format:check && pnpm typecheck && oxlint --deny-warnings " +
        "--allow vitest/require-mock-type-parameters --type-aware " +
        "--tsconfig tsconfig.test.json src test tools vitest.config.ts",
    );
    expect(tsconfig.include).toEqual(["src/**/*.ts", "test/**/*.ts", "vitest.config.ts"]);
  });

  it("documents source-checkout and user-supplied script bridge commands", async () => {
    const root = process.cwd();
    const [readme, channelSetup] = await Promise.all([
      fs.readFile(path.join(root, "README.md"), "utf8"),
      fs.readFile(path.join(root, "docs/channel-setup.md"), "utf8"),
    ]);

    expect(readme).toContain("use `pnpm dev` there rather than");
    expect(readme).toContain("`pnpm exec crabline`");
    expect(channelSetup).toContain("does not ship a generic OpenClaw gateway command bridge");
    expect(channelSetup).not.toContain("fixtures/examples/openclaw-bridge.yaml");
  });

  it("documents trusted script manifests and canonical WhatsApp Cloud targets", async () => {
    const root = process.cwd();
    const [readme, channelSetup] = await Promise.all([
      fs.readFile(path.join(root, "README.md"), "utf8"),
      fs.readFile(path.join(root, "docs/channel-setup.md"), "utf8"),
    ]);

    for (const document of [readme, channelSetup]) {
      expect(document).toContain("executable, trusted code");
      expect(document).toContain("only from sources you trust");
    }
    expect(channelSetup).toContain(
      "Matrix webhook ingress currently has no provider-native authentication mode",
    );
    expect(readme).toContain(
      "Built-in WhatsApp Cloud API users: digits-only `wa_id` values such as",
    );
    expect(readme).toContain("OpenClaw WhatsApp bridge groups: `120363001234567890@g.us`");
    expect(readme).not.toContain("WhatsApp users: `+15551234567`");
  });

  it("extracts pack metadata around lifecycle output", () => {
    const pack: NpmPackMetadata = {
      filename: "openclaw-crabline-0.1.9.tgz",
      files: [{ path: "dist/src/bin/crabline.js" }],
    };
    const outputs = [
      `> @openclaw/crabline prepare\n${JSON.stringify([pack], null, 2)}\n> prepare complete`,
      `npm notice run prepare\n${JSON.stringify({ "@openclaw/crabline": pack }, null, 2)}\nnpm notice complete`,
    ];

    for (const output of outputs) {
      expect(parseNpmPackOutput(output)).toEqual(pack);
    }
  });

  it("wraps Windows npm commands for cmd /s /c quote stripping", () => {
    expect(buildWindowsNpmCommand(["pack", "--pack-destination", "C:\\path with spaces"])).toBe(
      '""npm.cmd" "pack" "--pack-destination" "C:\\path with spaces""',
    );
  });
});

type NpmPackMetadata = {
  filename: string;
  files: Array<{ mode?: number; path: string; size?: number }>;
};

async function npmPackDryRun(root: string): Promise<NpmPackMetadata> {
  const { stdout } = await execNpm(["pack", "--dry-run", "--json"], {
    cwd: root,
    maxBuffer: 10 * 1024 * 1024,
  });
  return parseNpmPackOutput(stdout);
}

async function npmPack(root: string, destination: string): Promise<NpmPackMetadata> {
  const { stdout } = await execNpm(["pack", "--json", "--pack-destination", destination], {
    cwd: root,
    maxBuffer: 10 * 1024 * 1024,
  });
  return parseNpmPackOutput(stdout);
}

async function execNpm(
  args: string[],
  options: Parameters<typeof execFileAsync>[2],
): Promise<{ stderr: string; stdout: string }> {
  return execPackageManager("npm", args, options);
}

async function execPackageManager(
  command: "npm" | "pnpm",
  args: string[],
  options: Parameters<typeof execFileAsync>[2],
): Promise<{ stderr: string; stdout: string }> {
  const result =
    process.platform === "win32"
      ? await execFileAsync(
          process.env.ComSpec ?? "cmd.exe",
          ["/d", "/s", "/c", buildWindowsNpmCommand(args, command)],
          { ...options, windowsVerbatimArguments: true },
        )
      : await execFileAsync(command, args, options);
  return {
    stderr: String(result.stderr),
    stdout: String(result.stdout),
  };
}

function buildWindowsNpmCommand(args: string[], command = "npm"): string {
  return `"${[`${command}.cmd`, ...args].map(quoteCmdArgument).join(" ")}"`;
}

function quoteCmdArgument(value: string): string {
  return `"${value.replaceAll("%", "%%").replaceAll('"', '""')}"`;
}

function parseNpmPackOutput(output: string): NpmPackMetadata {
  let pack: NpmPackMetadata | undefined;
  for (let start = 0; start < output.length; start += 1) {
    if (!isJsonDocumentStart(output, start)) {
      continue;
    }
    const end = findJsonDocumentEnd(output, start);
    if (end === -1) {
      continue;
    }
    try {
      const metadata = JSON.parse(output.slice(start, end)) as unknown;
      const packs = Array.isArray(metadata)
        ? metadata
        : metadata && typeof metadata === "object"
          ? Object.values(metadata)
          : [];
      if (packs.length === 1 && isNpmPackMetadata(packs[0])) {
        pack = packs[0];
      }
    } catch {
      // Lifecycle output may contain JSON-like text before the metadata document.
    }
    start = end - 1;
  }
  if (!pack) {
    throw new Error("npm pack --dry-run returned no package metadata.");
  }
  return pack;
}

function isJsonDocumentStart(output: string, index: number): boolean {
  if (output[index] !== "{" && output[index] !== "[") {
    return false;
  }
  const lineStart = output.lastIndexOf("\n", index - 1) + 1;
  return output.slice(lineStart, index).trim() === "";
}

function findJsonDocumentEnd(output: string, start: number): number {
  const closingTokens: string[] = [];
  let escaped = false;
  let inString = false;
  for (let index = start; index < output.length; index += 1) {
    const token = output[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (token === "\\") {
        escaped = true;
      } else if (token === '"') {
        inString = false;
      }
      continue;
    }
    if (token === '"') {
      inString = true;
    } else if (token === "{") {
      closingTokens.push("}");
    } else if (token === "[") {
      closingTokens.push("]");
    } else if (token === "}" || token === "]") {
      if (closingTokens.pop() !== token) {
        return -1;
      }
      if (closingTokens.length === 0) {
        return index + 1;
      }
    }
  }
  return -1;
}

function isNpmPackMetadata(value: unknown): value is NpmPackMetadata {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as NpmPackMetadata).filename === "string" &&
    Array.isArray((value as NpmPackMetadata).files)
  );
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
