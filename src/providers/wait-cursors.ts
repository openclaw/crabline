import {
  cloneRecordedInboundCursor,
  createRecordedInboundCursor,
  waitForRecordedInbound,
  type RecordedInboundCursor,
} from "./recorder.js";

const MAX_WAIT_CURSORS = 64;

type WaitState = {
  active: number;
  cursor?: RecordedInboundCursor;
};

function hasAdvanced(candidate: RecordedInboundCursor, current: RecordedInboundCursor): boolean {
  if (candidate.readState.generation !== current.readState.generation) {
    return candidate.readState.generation > current.readState.generation;
  }
  if (candidate.readState.offset !== current.readState.offset) {
    return candidate.readState.offset > current.readState.offset;
  }
  return candidate.buffered.length < current.buffered.length;
}

export class WaitCursors {
  readonly #states = new Map<string, WaitState>();
  readonly #limit: "total" | "inactive";

  constructor(limit: "total" | "inactive") {
    this.#limit = limit;
  }

  clear(): void {
    this.#states.clear();
  }

  async wait(key: string, params: Omit<Parameters<typeof waitForRecordedInbound>[0], "cursor">) {
    const state: WaitState = this.#states.get(key) ?? { active: 0 };
    const cursor = state.cursor
      ? cloneRecordedInboundCursor(state.cursor)
      : createRecordedInboundCursor();
    state.active++;
    this.#states.delete(key);
    this.#states.set(key, state);
    this.#prune();
    try {
      const event = await waitForRecordedInbound({ ...params, cursor });
      // Concurrent waits finish out of order. Never rewind another wait or repopulate after cleanup.
      if (this.#states.get(key) === state && (!state.cursor || hasAdvanced(cursor, state.cursor))) {
        state.cursor = cursor;
      }
      return event;
    } finally {
      state.active--;
      if (!state.active && !state.cursor && this.#states.get(key) === state) {
        this.#states.delete(key);
      }
      this.#prune();
    }
  }

  #prune(): void {
    let excess = this.#states.size - MAX_WAIT_CURSORS;
    if (excess <= 0) {
      return;
    }
    // WhatsApp retains 64 idle cursors in addition to any active waits.
    if (this.#limit === "inactive") {
      for (const state of this.#states.values()) {
        if (state.active) {
          excess--;
        }
      }
    }
    for (const [key, state] of this.#states) {
      if (excess <= 0) {
        return;
      }
      if (!state.active) {
        this.#states.delete(key);
        excess--;
      }
    }
  }
}
