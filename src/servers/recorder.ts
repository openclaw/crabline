import { constants as fsConstants, type PathLike } from "node:fs";
import { createHash } from "node:crypto";
import { chmod, lstat, mkdir, open, readlink, realpath, stat as statPath } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import { lock } from "proper-lockfile";
import {
  createProcessOwnedLockFileSystem,
  initializeProcessOwnedLockIdentity,
} from "../platform/process-owned-lock.js";
import {
  createOwnerOnlyWindowsDirectory,
  readWindowsDirectoryNamespaceSecuritySnapshot,
  readWindowsDirectorySecuritySnapshot,
  type WindowsDirectorySecuritySnapshot,
} from "../platform/windows-acl.js";
import { isManagedRecorderDirectory } from "../platform/recorder-directory.js";
import {
  secureCachedWindowsLockRoot,
  type WindowsLockRootIdentity,
} from "../platform/windows-lock-root.js";
import type { ServerRequestEvent } from "./http.js";

export type ServerEventObserver = (event: ServerRequestEvent) => void | Promise<void>;

export class ServerRecorderCommittedError extends AggregateError {
  readonly committed = true;
  readonly indeterminate: boolean;

  constructor(
    filePath: string,
    operationError: unknown,
    relatedErrors: unknown[] = [],
    indeterminate = false,
  ) {
    super(
      [operationError, ...relatedErrors],
      indeterminate
        ? `Server recorder append may have been published for "${filePath}", but completion is indeterminate.`
        : `Server recorder append committed for "${filePath}", but subsequent work failed.`,
      { cause: operationError },
    );
    this.name = "ServerRecorderCommittedError";
    this.indeterminate = indeterminate;
  }
}

class ServerRecorderRotationError extends Error {}

class ServerRecorderDirectorySyncError extends AggregateError {
  constructor(
    readonly syncError: unknown,
    readonly closeError: unknown,
  ) {
    super(
      [syncError, closeError],
      "Server recorder directory sync and handle cleanup both failed.",
      { cause: syncError },
    );
  }
}

type RecorderFileIdentity = {
  dev: bigint;
  ino: bigint;
  nlink: bigint;
};

type ObserverTask = {
  markStarted: () => void;
  started: Promise<void>;
};

type ObserverPlan = {
  dependencies: Set<ObserverTask>;
  task: ObserverTask;
};

const pendingAppends = new Map<string, Promise<void>>();
const pendingAdmissions = new Map<string, Promise<void>>();
const pendingLogicalObservers = new Map<string, ObserverTask>();
const pendingPublicationObservers = new Map<string, ObserverTask>();
const securedWindowsLockRoots = new Map<string, Promise<WindowsLockRootIdentity>>();
const securedWindowsRecorderDirectories = new Map<string, Promise<WindowsLockRootIdentity>>();
const MAX_RECOVERY_VALIDATION_BYTES = 64 * 1024 * 1024;
const MAX_RECOVERY_SCAN_BYTES = MAX_RECOVERY_VALIDATION_BYTES + 1;
const RECORDER_LOCK_RETRY_MS = 100;
const RECORDER_LOCK_STALE_MS = 30_000;
const RECORDER_LOCK_UPDATE_MS = 10_000;
const RECORDER_LOCK_WAIT_MARGIN_MS = 5_000;
const RECORDER_LOCK_DIRECTORY_ENV = "CRABLINE_RECORDER_LOCK_DIR";
const RECORDER_PATH_ATTEMPTS = 3;
const RECORDER_ROTATION_ATTEMPTS = 3;
const TAIL_SCAN_CHUNK_BYTES = 64 * 1024;

async function readBufferAt(
  file: Awaited<ReturnType<typeof open>>,
  length: number,
  position: number,
): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let bytesRead = 0;
  while (bytesRead < length) {
    const result = await file.read(buffer, bytesRead, length - bytesRead, position + bytesRead);
    if (result.bytesRead === 0) {
      break;
    }
    bytesRead += result.bytesRead;
  }
  return buffer.subarray(0, bytesRead);
}

async function appendRecorderText(
  file: Awaited<ReturnType<typeof open>>,
  contents: string,
  position: number,
): Promise<void> {
  if (process.platform !== "win32") {
    await file.appendFile(contents, { encoding: "utf8" });
    return;
  }
  const buffer = Buffer.from(contents, "utf8");
  let written = 0;
  while (written < buffer.length) {
    const result = await file.write(buffer, written, buffer.length - written, position + written);
    if (result.bytesWritten === 0) {
      throw new Error("Server recorder append made no progress.");
    }
    written += result.bytesWritten;
  }
}

async function findIncompleteTailStart(
  file: Awaited<ReturnType<typeof open>>,
  fileSize: number,
): Promise<number> {
  let position = fileSize;
  while (position > 0) {
    const scannedBytes = fileSize - position;
    const remainingScanBytes = MAX_RECOVERY_SCAN_BYTES - scannedBytes;
    if (remainingScanBytes <= 0) {
      throw recoveryValidationLimitError();
    }
    const chunkStart = Math.max(0, position - Math.min(TAIL_SCAN_CHUNK_BYTES, remainingScanBytes));
    const chunk = await readBufferAt(file, position - chunkStart, chunkStart);
    const lastNewline = chunk.lastIndexOf(0x0a);
    if (lastNewline >= 0) {
      return chunkStart + lastNewline + 1;
    }
    if (chunk.length === 0) {
      break;
    }
    position = chunkStart;
  }
  return 0;
}

function recoveryValidationLimitError(): Error {
  return new Error(
    "Server recorder final record is too large to validate safely; refusing to modify it.",
  );
}

function recorderFileSize(size: bigint | number): number {
  const normalized = typeof size === "bigint" ? Number(size) : size;
  if (!Number.isSafeInteger(normalized) || normalized < 0) {
    throw new Error("Server recorder file size exceeds the supported range.");
  }
  return normalized;
}

async function openRecorderFile(
  filePath: string,
): Promise<{ created: boolean; file: Awaited<ReturnType<typeof open>> }> {
  try {
    return {
      created: true,
      file: await open(filePath, "ax+", 0o600),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }
    return {
      created: false,
      file: await open(
        filePath,
        // Windows callers secure the publication directory before reaching this open.
        process.platform === "win32"
          ? "r+"
          : fsConstants.O_RDWR |
              fsConstants.O_APPEND |
              fsConstants.O_NONBLOCK |
              fsConstants.O_NOFOLLOW,
        0o600,
      ),
    };
  }
}

async function truncateRecorderFile(
  file: Awaited<ReturnType<typeof open>>,
  filePath: string,
  expectedIdentity: string,
  length: number,
): Promise<boolean> {
  if (process.platform !== "win32") {
    await file.truncate(length);
    return true;
  }
  let repairFile: Awaited<ReturnType<typeof open>>;
  try {
    repairFile = await open(filePath, "r+");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR" || code === "EISDIR" || code === "ELOOP") {
      return false;
    }
    throw error;
  }
  let result = false;
  let operationFailed = false;
  let operationError: unknown;
  try {
    if (requireRecorderIdentity(await repairFile.stat({ bigint: true })) === expectedIdentity) {
      await repairFile.truncate(length);
      await repairFile.sync();
      result = true;
    }
  } catch (error) {
    operationFailed = true;
    operationError = error;
  }
  let closeFailed = false;
  let closeError: unknown;
  try {
    await repairFile.close();
  } catch (error) {
    closeFailed = true;
    closeError = error;
  }
  if (closeFailed) {
    if (operationFailed) {
      throw new AggregateError(
        [operationError, closeError],
        "Server recorder tail repair and repair-handle close both failed.",
        { cause: closeError },
      );
    }
    throw closeError;
  }
  if (operationFailed) {
    throw operationError;
  }
  return result;
}

async function syncDirectory(directoryPath: string): Promise<void> {
  if (process.platform === "win32") {
    return;
  }
  const directory = await open(directoryPath, "r");
  let syncError: unknown;
  try {
    await directory.sync();
  } catch (error) {
    syncError = error;
  }
  let closeError: unknown;
  try {
    await directory.close();
  } catch (error) {
    closeError = error;
  }
  if (syncError !== undefined && closeError !== undefined) {
    throw new ServerRecorderDirectorySyncError(syncError, closeError);
  }
  if (syncError !== undefined) {
    throw syncError;
  }
  if (closeError !== undefined) {
    throw closeError;
  }
}

async function syncRecorderPathAncestry(
  filePath: string,
  firstCreatedDirectory?: string,
): Promise<void> {
  if (process.platform === "win32") {
    return;
  }
  const resolvedFilePath = path.resolve(filePath);
  let currentPath = resolvedFilePath;
  const syncThroughPath =
    firstCreatedDirectory === undefined ? undefined : path.resolve(firstCreatedDirectory);
  for (;;) {
    const directoryPath = path.dirname(currentPath);
    const mandatory = syncThroughPath !== undefined || currentPath === resolvedFilePath;
    try {
      await syncDirectory(directoryPath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (!mandatory && (code === "EACCES" || code === "EPERM")) {
        return;
      }
      throw error;
    }
    if (syncThroughPath === undefined) {
      return;
    }
    if (currentPath === syncThroughPath) {
      return;
    }
    if (path.dirname(directoryPath) === directoryPath) {
      return;
    }
    currentPath = directoryPath;
  }
}

function recorderIdentity(stats: { dev?: bigint; ino?: bigint }): string | undefined {
  if (stats.dev === undefined || stats.ino === undefined) {
    return undefined;
  }
  return `${stats.dev}:${stats.ino}`;
}

function requireRecorderFileIdentity(stats: {
  dev?: bigint;
  ino?: bigint;
  isFile?: () => boolean;
  nlink?: bigint;
}): RecorderFileIdentity {
  if (stats.isFile?.() === false) {
    throw new Error("Server recorder path is not a regular file.");
  }
  if (stats.dev === undefined || stats.ino === undefined) {
    throw new Error("Server recorder file identity is unavailable.");
  }
  if (stats.nlink === undefined) {
    throw new Error("Server recorder file link count is unavailable.");
  }
  return {
    dev: stats.dev,
    ino: stats.ino,
    nlink: stats.nlink,
  };
}

async function recorderPathHasIdentity(
  filePath: string,
  expectedIdentity: string,
): Promise<boolean> {
  try {
    const stats = await statPath(filePath, { bigint: true });
    if (stats.isFile?.() === false) {
      throw new Error(`Server recorder path is not a regular file: ${filePath}`);
    }
    return recorderIdentity(stats) === expectedIdentity;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

async function recorderWindowsPathIsRegular(filePath: string): Promise<boolean> {
  try {
    const stats = await lstat(filePath, { bigint: true });
    if (stats.isSymbolicLink() || !stats.isFile()) {
      throw new Error(`Server recorder path is not a regular file: ${filePath}`);
    }
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return false;
    }
    throw error;
  }
}

function requireRecorderIdentity(stats: { dev?: bigint; ino?: bigint }): string {
  const identity = recorderIdentity(stats);
  if (identity === undefined) {
    throw new Error("Server recorder file identity is unavailable.");
  }
  return identity;
}

function recorderLockReleaseError(
  filePath: string,
  operationError: unknown,
  releaseError: unknown,
): AggregateError | ServerRecorderCommittedError {
  if (operationError instanceof ServerRecorderCommittedError) {
    return new ServerRecorderCommittedError(
      filePath,
      operationError,
      [releaseError],
      operationError.indeterminate,
    );
  }
  return new AggregateError(
    [operationError, releaseError],
    `Server recorder append and lock release both failed for "${filePath}".`,
    { cause: operationError },
  );
}

function recorderLockAcquisitionReleaseError(
  filePath: string,
  acquisitionError: unknown,
  releaseError: unknown,
): AggregateError {
  return new AggregateError(
    [acquisitionError, releaseError],
    `Server recorder shared lock acquisition and local lock release both failed for "${filePath}".`,
    { cause: acquisitionError },
  );
}

function recorderIdentityLockAcquisitionReleaseError(
  acquisitionError: unknown,
  releaseErrors: unknown[],
): AggregateError {
  return new AggregateError(
    [acquisitionError, ...releaseErrors],
    "Server recorder identity lock acquisition and cleanup both failed.",
    { cause: acquisitionError },
  );
}

function isRecorderLockContention(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as NodeJS.ErrnoException).code === "ELOCKED"
  );
}

async function verifyPrivateServerRecorderDirectory(
  directory: string,
  currentUserId: number,
  requirePrivateMode: boolean,
): Promise<void> {
  const handle = await open(
    directory,
    fsConstants.O_RDONLY | fsConstants.O_DIRECTORY | fsConstants.O_NOFOLLOW,
  );
  try {
    const identity = await handle.stat({ bigint: true });
    const current = await lstat(directory, { bigint: true });
    if (
      !identity.isDirectory() ||
      !current.isDirectory() ||
      current.isSymbolicLink() ||
      identity.dev !== current.dev ||
      identity.ino !== current.ino ||
      identity.uid !== BigInt(currentUserId) ||
      current.uid !== BigInt(currentUserId) ||
      (!requirePrivateMode && (identity.mode & 0o022n) !== 0n)
    ) {
      throw new Error("Server recorder lock directory is not privately owned.");
    }
    if (requirePrivateMode && (identity.mode & 0o777n) !== 0o700n) {
      await handle.chmod(0o700);
      const secured = await handle.stat({ bigint: true });
      if ((secured.mode & 0o777n) !== 0o700n) {
        throw new Error("Server recorder lock directory permissions are not private.");
      }
    }
  } finally {
    await handle.close();
  }
}

async function securePrivateServerRecorderLockRoot(
  baseDirectory: string,
  components: string[],
  currentUserId: number,
): Promise<string> {
  await verifyPrivateServerRecorderLockAncestry(baseDirectory, currentUserId);
  let currentPath = await realpath(baseDirectory);
  await verifyPrivateServerRecorderLockAncestry(currentPath, currentUserId);
  await verifyPrivateServerRecorderDirectory(currentPath, currentUserId, false);
  for (const component of components) {
    currentPath = path.join(currentPath, component);
    let created = false;
    try {
      await mkdir(currentPath, { mode: 0o700 });
      created = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
    }
    if (created) {
      await chmod(currentPath, 0o700);
    }
    await verifyPrivateServerRecorderDirectory(currentPath, currentUserId, true);
  }
  return currentPath;
}

async function verifyPrivateServerRecorderLockAncestry(
  directory: string,
  currentUserId: number,
): Promise<void> {
  let currentPath = path.resolve(directory);
  for (;;) {
    const current = await lstat(currentPath, { bigint: true });
    const ownerIsTrusted = current.uid === BigInt(currentUserId) || current.uid === 0n;
    if (current.isSymbolicLink()) {
      if (!ownerIsTrusted) {
        throw new Error("Server recorder lock directory parent namespace is not trusted.");
      }
    } else {
      const peerWritable = (current.mode & 0o022n) !== 0n;
      const sticky = (current.mode & 0o1000n) !== 0n;
      if (!current.isDirectory() || !ownerIsTrusted || (peerWritable && !sticky)) {
        throw new Error("Server recorder lock directory parent namespace is not trusted.");
      }
    }
    const parent = path.dirname(currentPath);
    if (parent === currentPath) {
      return;
    }
    currentPath = parent;
  }
}

async function serverRecorderUnixLockRoot(currentUserId: number): Promise<string> {
  let homeDirectory: string;
  try {
    homeDirectory = userInfo().homedir;
  } catch (error) {
    throw new Error(
      `Server recorder identity locking requires an OS account home or ${RECORDER_LOCK_DIRECTORY_ENV}.`,
      { cause: error },
    );
  }
  await verifyPrivateServerRecorderLockAncestry(homeDirectory, currentUserId);
  const cacheDirectory = path.join(homeDirectory, ".cache");
  let cacheCreated = false;
  try {
    await mkdir(cacheDirectory, { mode: 0o700 });
    cacheCreated = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }
  }
  if (cacheCreated) {
    await chmod(cacheDirectory, 0o700);
  }
  return await securePrivateServerRecorderLockRoot(
    cacheDirectory,
    ["crabline", "locks", "server-recorder"],
    currentUserId,
  );
}

type SecuredRecorderLockRoot = {
  assertIdentity(): Promise<void>;
  close(): Promise<void>;
  root: string;
};

type SecuredRecorderLockArtifact = {
  assertIdentity(): Promise<void>;
  close(): Promise<void>;
};

type RecorderLockArtifactIdentity = {
  dev: bigint;
  ino: bigint;
};

async function secureRecorderLockArtifact(
  lockTarget: string,
  expectedIdentity: RecorderLockArtifactIdentity,
): Promise<SecuredRecorderLockArtifact> {
  const lockDirectory = `${lockTarget}.lock`;
  let handle: Awaited<ReturnType<typeof open>>;
  try {
    handle = await open(
      lockDirectory,
      process.platform === "win32"
        ? "r"
        : fsConstants.O_RDONLY | fsConstants.O_DIRECTORY | fsConstants.O_NOFOLLOW,
    );
  } catch (error) {
    throw new Error("Server recorder shared lock artifact changed during acquisition.", {
      cause: error,
    });
  }
  try {
    const identity = await handle.stat({ bigint: true });
    const current = await lstat(lockDirectory, { bigint: true });
    if (
      !identity.isDirectory() ||
      !current.isDirectory() ||
      current.isSymbolicLink() ||
      identity.dev !== expectedIdentity.dev ||
      identity.ino !== expectedIdentity.ino ||
      identity.dev !== current.dev ||
      identity.ino !== current.ino
    ) {
      throw new Error("Server recorder shared lock artifact changed during acquisition.");
    }
    return {
      async assertIdentity() {
        const held = await handle.stat({ bigint: true });
        const candidate = await lstat(lockDirectory, { bigint: true });
        if (
          !held.isDirectory() ||
          !candidate.isDirectory() ||
          candidate.isSymbolicLink() ||
          held.dev !== identity.dev ||
          held.ino !== identity.ino ||
          candidate.dev !== identity.dev ||
          candidate.ino !== identity.ino
        ) {
          throw new Error("Server recorder shared lock artifact changed after acquisition.");
        }
      },
      async close() {
        await handle.close();
      },
    };
  } catch (error) {
    try {
      await handle.close();
    } catch (closeError) {
      const aggregateError = new AggregateError(
        [error, closeError],
        "Server recorder shared lock validation and handle cleanup both failed.",
      );
      aggregateError.cause = closeError;
      throw aggregateError;
    }
    throw error;
  }
}

async function secureRecorderLockRoot(root: string): Promise<SecuredRecorderLockRoot> {
  const configuredRoot = path.resolve(root);
  let windowsNamespace:
    | {
        path: string;
        snapshot: WindowsDirectorySecuritySnapshot;
      }
    | undefined;
  let currentUserId: number | undefined;
  if (process.platform === "win32") {
    const namespacePath = path.dirname(configuredRoot);
    // Writers may share the root ACL, but its parent namespace must not permit
    // an untrusted principal to replace that root.
    windowsNamespace = {
      path: namespacePath,
      snapshot: await readWindowsDirectoryNamespaceSecuritySnapshot(namespacePath),
    };
  } else {
    currentUserId = process.geteuid?.();
    if (currentUserId === undefined) {
      throw new Error("Server recorder identity locking requires a current user id.");
    }
    await verifyPrivateServerRecorderLockAncestry(path.dirname(configuredRoot), currentUserId);
  }
  const canonicalRoot = await realpath(configuredRoot);
  if (path.relative(configuredRoot, canonicalRoot) !== "") {
    throw new Error(
      `${RECORDER_LOCK_DIRECTORY_ENV} must name a canonical directory without symlink components.`,
    );
  }
  if (currentUserId !== undefined) {
    await verifyPrivateServerRecorderLockAncestry(path.dirname(canonicalRoot), currentUserId);
  }
  const handle = await open(
    canonicalRoot,
    process.platform === "win32"
      ? "r"
      : fsConstants.O_RDONLY | fsConstants.O_DIRECTORY | fsConstants.O_NOFOLLOW,
  );
  try {
    const identity = await handle.stat({ bigint: true });
    const current = await lstat(canonicalRoot, { bigint: true });
    if (
      !identity.isDirectory() ||
      !current.isDirectory() ||
      current.isSymbolicLink() ||
      identity.dev !== current.dev ||
      identity.ino !== current.ino
    ) {
      throw new Error("Server recorder lock directory changed while opening it.");
    }
    if (
      currentUserId !== undefined &&
      ((identity.mode & 0o002n) !== 0n || (current.mode & 0o002n) !== 0n)
    ) {
      throw new Error("Server recorder shared lock directory is writable by every local user.");
    }
    if (windowsNamespace) {
      const currentNamespace = await readWindowsDirectoryNamespaceSecuritySnapshot(
        windowsNamespace.path,
      );
      if (
        currentNamespace.identity !== windowsNamespace.snapshot.identity ||
        currentNamespace.securityDescriptor !== windowsNamespace.snapshot.securityDescriptor
      ) {
        throw new Error("Server recorder shared lock directory changed while opening it.");
      }
    }
    return {
      async assertIdentity() {
        if (currentUserId !== undefined) {
          await verifyPrivateServerRecorderLockAncestry(path.dirname(canonicalRoot), currentUserId);
        }
        const held = await handle.stat({ bigint: true });
        const candidate = await lstat(canonicalRoot, { bigint: true });
        if (
          !held.isDirectory() ||
          !candidate.isDirectory() ||
          candidate.isSymbolicLink() ||
          held.dev !== identity.dev ||
          held.ino !== identity.ino ||
          candidate.dev !== identity.dev ||
          candidate.ino !== identity.ino ||
          (currentUserId !== undefined &&
            ((held.mode & 0o002n) !== 0n || (candidate.mode & 0o002n) !== 0n))
        ) {
          throw new Error("Server recorder shared lock directory changed after validation.");
        }
        if (windowsNamespace) {
          const currentNamespace = await readWindowsDirectoryNamespaceSecuritySnapshot(
            windowsNamespace.path,
          );
          if (
            currentNamespace.identity !== windowsNamespace.snapshot.identity ||
            currentNamespace.securityDescriptor !== windowsNamespace.snapshot.securityDescriptor
          ) {
            throw new Error("Server recorder shared lock directory changed after validation.");
          }
        }
      },
      async close() {
        await handle.close();
      },
      root: canonicalRoot,
    };
  } catch (error) {
    try {
      await handle.close();
    } catch (closeError) {
      const aggregateError = new AggregateError(
        [error, closeError],
        "Server recorder lock-root validation and handle cleanup both failed.",
      );
      aggregateError.cause = closeError;
      throw aggregateError;
    }
    throw error;
  }
}

function recorderIdentityLockPath(root: string, identity: RecorderFileIdentity): string {
  return path.join(root, `recorder-${identity.dev}-${identity.ino}`);
}

function recorderSharedIdentityLockPath(root: string, identity: RecorderFileIdentity): string {
  // A shared inode can report different device numbers across mount namespaces.
  return path.join(root, `recorder-${identity.ino}`);
}

type RecorderLockTarget = {
  namespaces: SecuredRecorderLockRoot[];
  path: string;
};

function deduplicateRecorderLockTargets(targets: RecorderLockTarget[]): RecorderLockTarget[] {
  const retained = new Map<string, RecorderLockTarget>();
  for (const target of targets) {
    const resolved = path.resolve(target.path);
    const key =
      process.platform === "win32" ? path.win32.normalize(resolved).toLowerCase() : resolved;
    const existing = retained.get(key);
    if (existing) {
      for (const namespace of target.namespaces) {
        if (!existing.namespaces.includes(namespace)) {
          existing.namespaces.push(namespace);
        }
      }
      continue;
    }
    retained.set(key, { namespaces: [...target.namespaces], path: target.path });
  }
  return [...retained.values()];
}

export async function secureServerRecorderWindowsLockRoot(
  root: string,
  options: {
    createWindowsDirectory?: (directoryPath: string) => Promise<void>;
    readWindowsDirectorySecuritySnapshot?: (
      directoryPath: string,
    ) => Promise<WindowsDirectorySecuritySnapshot>;
  } = {},
): Promise<string> {
  const cacheKey = path.win32.normalize(path.resolve(root)).toLowerCase();
  return secureCachedWindowsLockRoot({
    cache: securedWindowsLockRoots,
    cacheKey,
    createDirectory: () =>
      (options.createWindowsDirectory ?? createOwnerOnlyWindowsDirectory)(root),
    errorPrefix: "Server recorder Windows lock root",
    readSecuritySnapshot: () =>
      (options.readWindowsDirectorySecuritySnapshot ?? readWindowsDirectorySecuritySnapshot)(root),
    root,
  });
}

async function secureServerRecorderWindowsDirectory(root: string): Promise<string> {
  const cacheKey = path.win32.normalize(path.resolve(root)).toLowerCase();
  return secureCachedWindowsLockRoot({
    cache: securedWindowsRecorderDirectories,
    cacheKey,
    createDirectory: async () => {
      try {
        const identity = await lstat(root);
        if (!identity.isDirectory() || identity.isSymbolicLink()) {
          throw new Error("Server recorder Windows directory is not a private directory.");
        }
        if (isManagedRecorderDirectory(root)) {
          await createOwnerOnlyWindowsDirectory(root);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
        await createOwnerOnlyWindowsDirectory(root);
      }
    },
    errorPrefix: "Server recorder Windows directory",
    readSecuritySnapshot: () => readWindowsDirectoryNamespaceSecuritySnapshot(root),
    root,
  });
}

function serverRecorderWindowsLockRoot(): string {
  const configuredRoot = process.env.LOCALAPPDATA?.trim();
  const localAppData =
    configuredRoot && path.isAbsolute(configuredRoot)
      ? configuredRoot
      : path.join(userInfo().homedir, "AppData", "Local");
  return path.join(localAppData, "Crabline", "locks", "server-recorder");
}

export function serverRecorderWindowsLockPath(root: string, filePath: string): string {
  const canonicalPath = path.win32.normalize(filePath).toLowerCase();
  const fingerprint = createHash("sha256").update(canonicalPath).digest("hex");
  return path.join(root, `recorder-${fingerprint}`);
}

async function recorderProcessLockTarget(filePath: string): Promise<string> {
  if (process.platform !== "win32") {
    return filePath;
  }
  const root = await secureServerRecorderWindowsLockRoot(serverRecorderWindowsLockRoot());
  return serverRecorderWindowsLockPath(root, filePath);
}

async function recorderLocalIdentityLockTarget(
  fileIdentity: RecorderFileIdentity,
): Promise<string> {
  if (process.platform === "win32") {
    const root = await secureServerRecorderWindowsLockRoot(serverRecorderWindowsLockRoot());
    return recorderIdentityLockPath(root, fileIdentity);
  }
  const currentUserId = process.geteuid?.();
  if (currentUserId === undefined) {
    throw new Error("Server recorder identity locking requires a current user id.");
  }
  return recorderIdentityLockPath(await serverRecorderUnixLockRoot(currentUserId), fileIdentity);
}

async function recorderIdentityLockTargets(
  fileIdentity: RecorderFileIdentity,
): Promise<RecorderLockTarget[]> {
  const configuredRoot = process.env[RECORDER_LOCK_DIRECTORY_ENV]?.trim();
  if (configuredRoot) {
    if (!path.isAbsolute(configuredRoot)) {
      throw new Error(`${RECORDER_LOCK_DIRECTORY_ENV} must be an absolute path.`);
    }
    const sharedRoot = await secureRecorderLockRoot(configuredRoot);
    try {
      // Lock every configured writer in the shared namespace before a first hardlink can appear.
      return deduplicateRecorderLockTargets([
        { namespaces: [], path: await recorderLocalIdentityLockTarget(fileIdentity) },
        {
          namespaces: [sharedRoot],
          path: recorderSharedIdentityLockPath(sharedRoot.root, fileIdentity),
        },
      ]);
    } catch (error) {
      await sharedRoot.close();
      throw error;
    }
  }
  if (fileIdentity.nlink > 1n) {
    throw new Error(
      `Server recorder hardlinks require ${RECORDER_LOCK_DIRECTORY_ENV} to name one shared writable lock directory for every writer.`,
    );
  }
  return deduplicateRecorderLockTargets([
    { namespaces: [], path: await recorderLocalIdentityLockTarget(fileIdentity) },
  ]);
}

type AcquiredRecorderLock = {
  artifactIdentity: RecorderLockArtifactIdentity | undefined;
  release(): Promise<void>;
};

async function acquireSingleRecorderLock(filePath: string): Promise<AcquiredRecorderLock> {
  const deadline = performance.now() + RECORDER_LOCK_STALE_MS + RECORDER_LOCK_WAIT_MARGIN_MS;
  const lockDirectory = path.resolve(`${filePath}.lock`);
  let artifactIdentity: RecorderLockArtifactIdentity | undefined;
  const lockFileSystem = createProcessOwnedLockFileSystem({
    onDirectoryOwned(directoryPath, identity) {
      if (path.resolve(directoryPath) === lockDirectory) {
        artifactIdentity = identity;
      }
    },
  });
  // proper-lockfile reports a failed initial mtime probe before its rmdir settles.
  const trackedFileSystem = Object.create(lockFileSystem) as typeof lockFileSystem;
  const removeDirectory = lockFileSystem.rmdir.bind(lockFileSystem);
  let pendingRemoval: Promise<void> | undefined;
  trackedFileSystem.rmdir = ((
    directory: PathLike,
    callback: (error: NodeJS.ErrnoException | null) => void,
  ) => {
    pendingRemoval = new Promise<void>((resolve) => {
      removeDirectory(directory, (error) => {
        callback(error);
        resolve();
      });
    });
  }) as typeof lockFileSystem.rmdir;
  for (;;) {
    try {
      const release = await lock(filePath, {
        fs: trackedFileSystem,
        realpath: false,
        retries: 0,
        stale: RECORDER_LOCK_STALE_MS,
        update: RECORDER_LOCK_UPDATE_MS,
      });
      return { artifactIdentity, release };
    } catch (error) {
      await pendingRemoval;
      if (!isRecorderLockContention(error)) {
        throw error;
      }
      const remainingMs = deadline - performance.now();
      if (remainingMs <= 0) {
        throw error;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(RECORDER_LOCK_RETRY_MS, remainingMs)),
      );
    }
  }
}

async function releaseRecorderLockSet(releases: Array<() => Promise<void>>): Promise<void> {
  const errors: unknown[] = [];
  for (const release of releases.reverse()) {
    try {
      await release();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length === 1) {
    throw errors[0];
  }
  if (errors.length > 1) {
    throw new AggregateError(errors, "Multiple server recorder locks failed to release.");
  }
}

async function acquireRecorderLock(
  filePath: string,
  useProcessLocalWindowsTarget = true,
): Promise<AcquiredRecorderLock> {
  if (process.platform !== "win32" || !useProcessLocalWindowsTarget) {
    return await acquireSingleRecorderLock(filePath);
  }
  const localLock = await acquireSingleRecorderLock(await recorderProcessLockTarget(filePath));
  try {
    const sharedLock = await acquireSingleRecorderLock(filePath);
    return {
      artifactIdentity: sharedLock.artifactIdentity,
      async release() {
        await releaseRecorderLockSet([localLock.release, sharedLock.release]);
      },
    };
  } catch (error) {
    const [releaseResult] = await Promise.allSettled([localLock.release()]);
    if (releaseResult?.status === "rejected") {
      throw recorderLockAcquisitionReleaseError(filePath, error, releaseResult.reason);
    }
    throw error;
  }
}

async function acquireRecorderIdentityLock(identity: RecorderFileIdentity): Promise<{
  assertNamespace(): Promise<void>;
  release(): Promise<void>;
}> {
  const releases: Array<() => Promise<void>> = [];
  const artifacts = new Set<SecuredRecorderLockArtifact>();
  const namespaces = new Set<SecuredRecorderLockRoot>();
  const closeBindings = async (): Promise<unknown[]> => {
    const closeResults = await Promise.allSettled(
      [...artifacts, ...namespaces].map(async (binding) => binding.close()),
    );
    return closeResults
      .filter((result): result is PromiseRejectedResult => result.status === "rejected")
      .map((result) => result.reason);
  };
  const assertNamespaces = async (): Promise<void> => {
    for (const namespace of namespaces) {
      await namespace.assertIdentity();
    }
    for (const artifact of artifacts) {
      await artifact.assertIdentity();
    }
  };
  try {
    const targets = await recorderIdentityLockTargets(identity);
    for (const target of targets) {
      for (const namespace of target.namespaces) {
        namespaces.add(namespace);
      }
    }
    for (const target of targets) {
      for (const namespace of target.namespaces) {
        await namespace.assertIdentity();
      }
      const acquired = await acquireRecorderLock(target.path, false);
      try {
        if (target.namespaces.length > 0) {
          if (!acquired.artifactIdentity) {
            throw new Error(
              "Server recorder shared lock identity is unavailable after acquisition.",
            );
          }
          artifacts.add(await secureRecorderLockArtifact(target.path, acquired.artifactIdentity));
        }
      } catch (error) {
        try {
          await acquired.release();
        } catch (releaseError) {
          throw recorderLockAcquisitionReleaseError(target.path, error, releaseError);
        }
        throw error;
      }
      releases.push(acquired.release);
      for (const namespace of target.namespaces) {
        await namespace.assertIdentity();
      }
    }
  } catch (error) {
    const releaseResults = await Promise.allSettled(
      releases.reverse().map(async (release) => release()),
    );
    const releaseErrors = releaseResults
      .filter((result): result is PromiseRejectedResult => result.status === "rejected")
      .map((result) => result.reason);
    const cleanupErrors = [...releaseErrors, ...(await closeBindings())];
    if (cleanupErrors.length > 0) {
      throw recorderIdentityLockAcquisitionReleaseError(error, cleanupErrors);
    }
    throw error;
  }
  return {
    assertNamespace: assertNamespaces,
    async release() {
      let releaseError: unknown;
      try {
        await releaseRecorderLockSet(releases);
      } catch (error) {
        releaseError = error;
      }
      const closeErrors = await closeBindings();
      if (releaseError !== undefined) {
        if (closeErrors.length > 0) {
          throw new AggregateError(
            [releaseError, ...closeErrors],
            "Server recorder identity lock and namespace cleanup both failed.",
            { cause: releaseError },
          );
        }
        throw releaseError;
      }
      if (closeErrors.length === 1) {
        throw closeErrors[0];
      }
      if (closeErrors.length > 1) {
        throw new AggregateError(
          closeErrors,
          "Multiple server recorder lock namespaces failed to close.",
        );
      }
    },
  };
}

async function withRecorderLock(
  lockPath: string,
  logicalPath: string,
  operation: () => Promise<boolean | undefined>,
): Promise<boolean | undefined> {
  const { release } = await acquireRecorderLock(lockPath);
  let operationFailed = false;
  let operationError: unknown;
  let result: boolean | undefined;
  try {
    result = await operation();
  } catch (error) {
    operationFailed = true;
    operationError = error;
  }
  try {
    await release();
  } catch (releaseError) {
    if (operationFailed) {
      throw recorderLockReleaseError(logicalPath, operationError, releaseError);
    }
    if (result === true) {
      throw new ServerRecorderCommittedError(logicalPath, releaseError);
    }
    throw releaseError;
  }
  if (operationFailed) {
    throw operationError;
  }
  return result;
}

async function closeRecorderAttempt(params: {
  committed: boolean;
  file: Awaited<ReturnType<typeof open>>;
  filePath: string;
  operationFailed: boolean;
  operationError: unknown;
}): Promise<void> {
  let closeFailed = false;
  let closeError: unknown;
  try {
    await params.file.close();
  } catch (error) {
    closeFailed = true;
    closeError = error;
  }
  if (closeFailed) {
    if (params.operationFailed) {
      if (params.operationError instanceof ServerRecorderCommittedError) {
        throw new ServerRecorderCommittedError(
          params.filePath,
          params.operationError,
          [closeError],
          params.operationError.indeterminate,
        );
      }
      throw new AggregateError(
        [params.operationError, closeError],
        "Server recorder operation and file close both failed.",
        { cause: closeError },
      );
    }
    if (params.committed) {
      throw new ServerRecorderCommittedError(params.filePath, closeError);
    }
    throw closeError;
  }
  if (params.operationFailed) {
    throw params.operationError;
  }
}

async function appendRecorderAttempt(params: {
  createdDirectory: string | undefined;
  logicalPath: string;
  line: string;
  publicationPath: string;
}): Promise<"committed" | "retargeted" | "retry"> {
  const opened = await openRecorderFile(params.publicationPath);
  const { file } = opened;
  let committed = false;
  let operationFailed = false;
  let operationError: unknown;
  let identityLock:
    | {
        assertNamespace(): Promise<void>;
        release(): Promise<void>;
      }
    | undefined;
  let result: "committed" | "retargeted" | "retry" | undefined;
  try {
    const openedStats = await file.stat({ bigint: true });
    const lockedIdentity = requireRecorderFileIdentity(openedStats);
    let identity = `${lockedIdentity.dev}:${lockedIdentity.ino}`;
    if (opened.created) {
      await file.chmod(0o600);
    }
    if (
      process.platform === "win32" &&
      !(await recorderWindowsPathIsRegular(params.publicationPath))
    ) {
      result = "retry";
    } else if (!(await recorderPathHasIdentity(params.publicationPath, identity))) {
      result = "retry";
    } else {
      identityLock = await acquireRecorderIdentityLock(lockedIdentity);
      await identityLock.assertNamespace();
      // Lock acquisition may have blocked while another writer repaired or appended.
      let stats = await file.stat({ bigint: true });
      const currentIdentity = requireRecorderFileIdentity(stats);
      identity = requireRecorderIdentity(stats);
      if (
        currentIdentity.dev !== lockedIdentity.dev ||
        currentIdentity.ino !== lockedIdentity.ino ||
        currentIdentity.nlink !== lockedIdentity.nlink ||
        !(await recorderPathHasIdentity(params.publicationPath, identity))
      ) {
        result = "retry";
      } else if ((await resolveRecorderPath(params.logicalPath)) !== params.publicationPath) {
        result = "retargeted";
      }
      if (result === undefined) {
        const fileSize = recorderFileSize(stats.size);
        if (fileSize > 0) {
          const finalByte = await readBufferAt(file, 1, fileSize - 1);
          if (finalByte[0] !== 0x0a) {
            const tailStart = await findIncompleteTailStart(file, fileSize);
            const tailLength = fileSize - tailStart;
            if (tailLength > MAX_RECOVERY_VALIDATION_BYTES) {
              throw recoveryValidationLimitError();
            }
            const tail = await readBufferAt(file, tailLength, tailStart);
            if (tail.length !== tailLength) {
              throw new Error("Server recorder changed while repairing its final record.");
            }
            try {
              JSON.parse(tail.toString("utf8"));
              await identityLock.assertNamespace();
              await appendRecorderText(file, "\n", fileSize);
            } catch (error) {
              if (!(error instanceof SyntaxError)) {
                throw error;
              }
              await identityLock.assertNamespace();
              if (
                !(await truncateRecorderFile(file, params.publicationPath, identity, tailStart))
              ) {
                result = "retry";
              }
            }
          }
        }
        if (result === undefined) {
          // Repair and truncation change EOF; refresh it before a positional Windows append.
          stats = await file.stat({ bigint: true });
          identity = requireRecorderIdentity(stats);
        }
        if (
          result === undefined &&
          !(await recorderPathHasIdentity(params.publicationPath, identity))
        ) {
          result = "retry";
        } else if (result === undefined) {
          try {
            await identityLock.assertNamespace();
            await appendRecorderText(file, params.line, recorderFileSize(stats.size));
            await file.sync();
            if (
              !(await recorderPathHasIdentity(params.publicationPath, identity)) ||
              (await resolveRecorderPath(params.logicalPath)) !== params.publicationPath
            ) {
              throw new ServerRecorderCommittedError(
                params.logicalPath,
                new ServerRecorderRotationError("Server recorder rotated during append."),
              );
            } else {
              const firstCreatedPath =
                params.createdDirectory ?? (opened.created ? params.publicationPath : undefined);
              await syncRecorderPathAncestry(params.publicationPath, firstCreatedPath);
              if (
                !(await recorderPathHasIdentity(params.publicationPath, identity)) ||
                (await resolveRecorderPath(params.logicalPath)) !== params.publicationPath
              ) {
                throw new ServerRecorderCommittedError(
                  params.logicalPath,
                  new ServerRecorderRotationError(
                    "Server recorder rotated while syncing path ancestry.",
                  ),
                );
              } else {
                committed = true;
                result = "committed";
              }
            }
          } catch (error) {
            if (error instanceof ServerRecorderCommittedError) {
              throw error;
            }
            if (error instanceof ServerRecorderDirectorySyncError) {
              throw new ServerRecorderCommittedError(
                params.logicalPath,
                error.syncError,
                [error.closeError],
                true,
              );
            }
            throw new ServerRecorderCommittedError(params.logicalPath, error, [], true);
          }
        }
      }
    }
  } catch (error) {
    operationFailed = true;
    operationError = error;
  }
  if (identityLock) {
    try {
      await identityLock.release();
    } catch (releaseError) {
      if (operationFailed) {
        operationError = recorderLockReleaseError(params.logicalPath, operationError, releaseError);
      } else {
        operationFailed = true;
        operationError = committed
          ? new ServerRecorderCommittedError(params.logicalPath, releaseError)
          : releaseError;
      }
    }
  }
  await closeRecorderAttempt({
    committed,
    file,
    filePath: params.logicalPath,
    operationError,
    operationFailed,
  });
  return result ?? "retry";
}

async function resolveRecorderPath(filePath: string): Promise<string> {
  try {
    return await realpath(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  try {
    if ((await lstat(filePath)).isSymbolicLink()) {
      const target = await readlink(filePath);
      return await resolveRecorderPath(path.resolve(path.dirname(filePath), target));
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  return path.join(await resolveRecorderPath(path.dirname(filePath)), path.basename(filePath));
}

function planObserver(params: {
  key: string;
  logicalPath: string;
  onEvent: ServerEventObserver | undefined;
}): ObserverPlan | undefined {
  if (params.onEvent === undefined) {
    return undefined;
  }
  const dependencies = new Set<ObserverTask>();
  const previousLogical = pendingLogicalObservers.get(params.logicalPath);
  const previousPublication = pendingPublicationObservers.get(params.key);
  if (previousLogical !== undefined) {
    dependencies.add(previousLogical);
  }
  if (previousPublication !== undefined) {
    dependencies.add(previousPublication);
  }
  let markStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const task: ObserverTask = {
    markStarted,
    started,
  };
  return { dependencies, task };
}

function activateObserver(params: {
  event: ServerRequestEvent;
  key: string;
  logicalPath: string;
  onEvent: ServerEventObserver | undefined;
  plan: ObserverPlan | undefined;
}): Promise<void> {
  if (params.onEvent === undefined || params.plan === undefined) {
    return Promise.resolve();
  }
  const { dependencies, task } = params.plan;
  const current = Promise.all(
    [...dependencies].map((dependency) => dependency.started.catch(() => {})),
  ).then(async () => {
    try {
      const observation = params.onEvent?.(params.event);
      task.markStarted();
      await observation;
    } catch (error) {
      task.markStarted();
      throw new ServerRecorderCommittedError(params.logicalPath, error);
    }
  });
  pendingLogicalObservers.set(params.logicalPath, task);
  pendingPublicationObservers.set(params.key, task);
  void current.then(
    () => {
      if (pendingLogicalObservers.get(params.logicalPath) === task) {
        pendingLogicalObservers.delete(params.logicalPath);
      }
      if (pendingPublicationObservers.get(params.key) === task) {
        pendingPublicationObservers.delete(params.key);
      }
    },
    () => {
      if (pendingLogicalObservers.get(params.logicalPath) === task) {
        pendingLogicalObservers.delete(params.logicalPath);
      }
      if (pendingPublicationObservers.get(params.key) === task) {
        pendingPublicationObservers.delete(params.key);
      }
    },
  );
  return current;
}

type RecorderAppendResult = {
  observation: Promise<void>;
};

async function appendResolvedJsonLine(params: {
  event: ServerRequestEvent;
  line: string;
  logicalPath: string;
  onEvent: ServerEventObserver | undefined;
}): Promise<RecorderAppendResult | undefined> {
  const { logicalPath } = params;
  const key = await resolveRecorderPath(logicalPath);
  const previous = pendingAppends.get(key) ?? Promise.resolve();
  const current = previous
    .catch(() => {})
    .then(async () => {
      const observerPlan = planObserver({
        key,
        logicalPath,
        onEvent: params.onEvent,
      });
      let observerActivated = false;
      try {
        const directory = path.dirname(key);
        let createdDirectory: string | undefined;
        if (process.platform === "win32") {
          await secureServerRecorderWindowsDirectory(directory);
        } else {
          createdDirectory = await mkdir(directory, { mode: 0o700, recursive: true });
          if (createdDirectory !== undefined || isManagedRecorderDirectory(directory)) {
            await chmod(directory, 0o700);
          }
        }
        // Keep the cross-process lock through append verification.
        const committed = await withRecorderLock(key, logicalPath, async () => {
          if ((await resolveRecorderPath(logicalPath)) !== key) {
            return undefined;
          }
          for (let attempt = 0; attempt < RECORDER_ROTATION_ATTEMPTS; attempt++) {
            const result = await appendRecorderAttempt({
              createdDirectory,
              logicalPath,
              line: params.line,
              publicationPath: key,
            });
            if (result === "committed") {
              return true;
            }
            if (result === "retargeted") {
              return undefined;
            }
          }
          throw new ServerRecorderRotationError(
            `Server recorder rotation retries exhausted for "${logicalPath}".`,
          );
        });
        if (committed !== true) {
          return undefined;
        }
        observerActivated = true;
        return {
          observation: activateObserver({
            event: params.event,
            key,
            logicalPath,
            onEvent: params.onEvent,
            plan: observerPlan,
          }),
        };
      } finally {
        if (!observerActivated) {
          observerPlan?.task.markStarted();
        }
      }
    });
  const tail = current.then(
    () => undefined,
    () => undefined,
  );
  pendingAppends.set(key, tail);

  try {
    return await current;
  } finally {
    if (pendingAppends.get(key) === tail) {
      pendingAppends.delete(key);
    }
  }
}

async function appendJsonLine(params: {
  event: ServerRequestEvent;
  line: string;
  onEvent: ServerEventObserver | undefined;
  recorderPath: string;
}): Promise<RecorderAppendResult> {
  const logicalPath = path.resolve(params.recorderPath);
  const previous = pendingAdmissions.get(logicalPath) ?? Promise.resolve();
  const current = previous
    .catch(() => {})
    .then(async () => {
      for (let attempt = 0; attempt < RECORDER_PATH_ATTEMPTS; attempt++) {
        const result = await appendResolvedJsonLine({
          event: params.event,
          line: params.line,
          logicalPath,
          onEvent: params.onEvent,
        });
        if (result !== undefined) {
          return result;
        }
      }
      throw new ServerRecorderRotationError(
        `Server recorder path retries exhausted for "${logicalPath}".`,
      );
    });
  const tail = current.then(
    () => undefined,
    () => undefined,
  );
  pendingAdmissions.set(logicalPath, tail);

  let result: RecorderAppendResult;
  try {
    result = await current;
  } finally {
    if (pendingAdmissions.get(logicalPath) === tail) {
      pendingAdmissions.delete(logicalPath);
    }
  }
  return result;
}

function snapshotServerEvent(event: ServerRequestEvent): {
  event: ServerRequestEvent;
  line: string;
} {
  const serialized = JSON.stringify(event);
  if (serialized === undefined) {
    throw new TypeError("Server recorder event is not JSON-serializable.");
  }
  return {
    event: JSON.parse(serialized) as ServerRequestEvent,
    line: `${serialized}\n`,
  };
}

type ServerRecorderWrite = {
  event: ServerRequestEvent;
  onEvent: ServerEventObserver | undefined;
  recorderPath: string;
};

export async function recordServerEvent(
  params: ServerRecorderWrite,
  pending?: Set<Promise<RecorderAppendResult>>,
): Promise<void> {
  const snapshot = snapshotServerEvent(params.event);
  const persistence = appendJsonLine({
    ...snapshot,
    onEvent: params.onEvent,
    recorderPath: params.recorderPath,
  });
  pending?.add(persistence);
  let result: RecorderAppendResult;
  try {
    result = await persistence;
  } finally {
    pending?.delete(persistence);
  }
  await result.observation;
}

export async function recordCommittedServerEvent(
  params: ServerRecorderWrite,
  pending?: Set<Promise<RecorderAppendResult>>,
): Promise<void> {
  try {
    await recordServerEvent(params, pending);
  } catch {
    // The provider mutation already committed, so telemetry failure cannot change its response.
  }
}

/** Runs a read while recorder admissions and cross-process appends are blocked at a record boundary. */
export async function withServerRecorderSnapshot<T>(params: {
  read: () => Promise<T>;
  recorderPath: string;
}): Promise<T> {
  const logicalPath = path.resolve(params.recorderPath);
  const previous = pendingAdmissions.get(logicalPath) ?? Promise.resolve();
  const current = previous
    .catch(() => {})
    .then(async () => {
      const publicationPath = await resolveRecorderPath(logicalPath);
      const { release } = await acquireRecorderLock(publicationPath);
      let result: T;
      try {
        result = await params.read();
      } catch (error) {
        try {
          await release();
        } catch (releaseError) {
          throw recorderLockReleaseError(logicalPath, error, releaseError);
        }
        throw error;
      }
      await release();
      return result;
    });
  const tail = current.then(
    () => undefined,
    () => undefined,
  );
  pendingAdmissions.set(logicalPath, tail);
  try {
    return await current;
  } finally {
    if (pendingAdmissions.get(logicalPath) === tail) {
      pendingAdmissions.delete(logicalPath);
    }
  }
}

export type RecorderEvent = ServerRequestEvent & { accepted?: boolean | undefined };

export type ServerRecorder = {
  record(event: RecorderEvent): Promise<void>;
  recordCommitted(event: RecorderEvent): Promise<void>;
  close(): Promise<void>;
};

export function createServerRecorder(params: {
  recorderPath: string;
  onEvent: ServerEventObserver | undefined;
}): ServerRecorder {
  initializeProcessOwnedLockIdentity();
  const pending = new Set<Promise<RecorderAppendResult>>();
  let closing = false;
  const record = async (event: ServerRequestEvent, committed: boolean) => {
    if (closing) {
      if (committed) {
        return;
      }
      throw new Error("Server recorder is closed.");
    }
    await (committed ? recordCommittedServerEvent : recordServerEvent)(
      { ...params, event },
      pending,
    );
  };
  return {
    record: (event) => record(event, false),
    recordCommitted: (event) => record(event, true),
    async close() {
      closing = true;
      // Observers can call close themselves; only persistence owns recorder artifacts.
      await Promise.allSettled(pending);
    },
  };
}
