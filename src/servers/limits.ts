export function requirePositiveLimit(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive safe integer.`);
  }
  return value;
}

export function resolvePositiveLimit(
  value: number | undefined,
  name: string,
  fallback: number,
): number {
  return value === undefined ? fallback : requirePositiveLimit(value, name);
}

export function resolveMaxPendingInboundEvents(value: number | undefined): number {
  return resolvePositiveLimit(value, "maxPendingInboundEvents", 1_000);
}
