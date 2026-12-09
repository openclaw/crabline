import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { main } from "protobufjs-cli/pbjs.js";

const output = await promisify(main)([
  "--target",
  "static-module",
  "--wrap",
  "esm",
  "--keep-case",
  "--lint",
  "eslint-disable curly, eqeqeq, no-shadow",
  "--no-create",
  "--no-delimited",
  "--no-typeurl",
  "--no-comments",
  "--no-service",
  "src/servers/feishu-wire.proto",
]);
const sharedRoot = 'const $root = $protobuf.roots["default"] || ($protobuf.roots["default"] = {});';
assert.ok(output.includes(sharedRoot), "Expected the generated root declaration");
await writeFile(
  "src/servers/feishu-wire.generated.js",
  output.replace(sharedRoot, "const $root = {};"),
);
