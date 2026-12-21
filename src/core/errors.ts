import { EXIT_CODES, type ExitCode } from "./exit-codes.js";

const KIND_TO_EXIT = {
  config: EXIT_CODES.CONFIG,
  auth: EXIT_CODES.AUTH,
  connectivity: EXIT_CODES.CONNECTIVITY,
  outbound: EXIT_CODES.OUTBOUND,
  inbound: EXIT_CODES.INBOUND,
  timeout: EXIT_CODES.TIMEOUT,
  assertion: EXIT_CODES.ASSERTION,
} as const;

export type FailureKind = keyof typeof KIND_TO_EXIT;

export function failureExitCode(kind: FailureKind | undefined): ExitCode {
  return kind ? KIND_TO_EXIT[kind] : EXIT_CODES.FAILURE;
}

export class CrablineError extends Error {
  readonly exitCode: ExitCode;
  readonly hasExplicitExitCode: boolean;
  readonly kind: FailureKind | undefined;

  constructor(
    message: string,
    options?: { cause?: unknown; exitCode?: ExitCode; kind?: FailureKind },
  ) {
    super(message, options);
    this.name = "CrablineError";
    this.hasExplicitExitCode = options?.exitCode !== undefined;
    this.kind = options?.kind;
    this.exitCode =
      options?.exitCode === EXIT_CODES.SUCCESS
        ? EXIT_CODES.FAILURE
        : (options?.exitCode ?? failureExitCode(options?.kind));
  }
}

export function ensureErrorMessage(error: unknown): string {
  try {
    if (error instanceof Error) {
      const message: unknown = error.message;
      return typeof message === "string" ? message : String(message);
    }
    return String(error);
  } catch {
    return "Unknown error";
  }
}
