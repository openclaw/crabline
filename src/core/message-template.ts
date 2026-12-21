import type { FixtureDefinition } from "../config/schema.js";

export function createOutboundText(fixture: FixtureDefinition, nonce: string): string {
  const prefix = `crabline ${fixture.mode} ${fixture.id}`;
  if (fixture.mode === "agent") {
    return `${prefix} nonce=${nonce}. Reply with ACK ${nonce}.`;
  }

  return `${prefix} nonce=${nonce}`;
}
