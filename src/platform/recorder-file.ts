import type { FileHandle } from "node:fs/promises";
import path from "node:path";

export async function readBufferAt(
  handle: FileHandle,
  length: number,
  position: number,
): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let bytesRead = 0;

  while (bytesRead < length) {
    const result = await handle.read(buffer, bytesRead, length - bytesRead, position + bytesRead);
    if (result.bytesRead === 0) {
      break;
    }
    bytesRead += result.bytesRead;
  }

  return buffer.subarray(0, bytesRead);
}

export async function syncRecorderPathAncestry(
  filePath: string,
  firstCreatedDirectory: string | undefined,
  syncDirectory: (directory: string) => Promise<void>,
): Promise<void> {
  if (process.platform === "win32") {
    return;
  }
  let current = path.resolve(filePath);
  const firstCreated =
    firstCreatedDirectory === undefined ? undefined : path.resolve(firstCreatedDirectory);
  for (;;) {
    const parent = path.dirname(current);
    // Each new entry must be durable in its parent, including the first directory created.
    await syncDirectory(parent);
    if (firstCreated === undefined || current === firstCreated || path.dirname(parent) === parent) {
      return;
    }
    current = parent;
  }
}
