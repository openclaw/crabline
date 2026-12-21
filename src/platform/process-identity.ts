import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolveWindowsPowerShellPath } from "./windows-acl.js";

const MAX_PROCESS_ID = 2_147_483_647;

export function isValidProcessId(pid: unknown): pid is number {
  return typeof pid === "number" && Number.isSafeInteger(pid) && pid > 0 && pid <= MAX_PROCESS_ID;
}

export function isProcessAlive(pid: number): boolean {
  if (!isValidProcessId(pid)) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export function processIdentityFromLinuxStat(value: string, bootId: string): string | null {
  const normalizedBootId = bootId.trim();
  if (!/^[0-9a-f-]{16,64}$/iu.test(normalizedBootId)) {
    return null;
  }
  const commandEnd = value.lastIndexOf(") ");
  if (commandEnd < 0) {
    return null;
  }
  const startTicks = value
    .slice(commandEnd + 2)
    .trim()
    .split(/\s+/u)[19];
  return startTicks && /^\d+$/u.test(startTicks) ? `linux:${normalizedBootId}:${startTicks}` : null;
}

export function preciseDarwinIdentity(processDetails: string, bootTime: string): string | null {
  const bootMatch = /\bsec = (\d+), usec = (\d+)\b/u.exec(bootTime);
  const launchMatch =
    /^Launch Time:\s*(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\.(\d{3,6}) ([+-])(\d{2})(\d{2})$/mu.exec(
      processDetails,
    );
  if (!bootMatch || !launchMatch) {
    return null;
  }
  const [, year, month, day, hour, minute, second, fraction = "", sign, offsetHour, offsetMinute] =
    launchMatch;
  const offsetMs =
    (Number(offsetHour) * 60 + Number(offsetMinute)) * 60_000 * (sign === "+" ? 1 : -1);
  const fractionMicros = Number(fraction.padEnd(6, "0"));
  const utcMilliseconds =
    Date.UTC(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
      Math.floor(fractionMicros / 1_000),
    ) - offsetMs;
  if (!Number.isSafeInteger(utcMilliseconds) || utcMilliseconds <= 0) {
    return null;
  }
  const startedAtMicros = BigInt(utcMilliseconds) * 1_000n + BigInt(fractionMicros % 1_000);
  return `darwin:${bootMatch[1]}.${bootMatch[2]}:us:${startedAtMicros}`;
}

export function processIdentityFromDarwin(
  processStartedAt: string,
  bootTime: string,
): string | null {
  const precise = preciseDarwinIdentity(processStartedAt, bootTime);
  if (precise) {
    return precise;
  }
  // Earlier readiness locks record the normalized output of ps -o lstart.
  const bootMatch = /\bsec = (\d+), usec = (\d+)\b/u.exec(bootTime);
  const normalizedStartedAt = processStartedAt.trim().replace(/\s+/gu, " ");
  if (!bootMatch || normalizedStartedAt.length === 0 || normalizedStartedAt.length > 64) {
    return null;
  }
  return `darwin:${bootMatch[1]}.${bootMatch[2]}:${normalizedStartedAt}`;
}

export function darwinProcessIdentityEnvironment(
  environment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  return { ...environment, LC_ALL: "C", TZ: "UTC" };
}

export function readNativeProcessIdentity(pid: number): string | null {
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    return null;
  }
  if (process.platform === "darwin") {
    return readPreciseDarwinIdentity(pid);
  }
  if (process.platform === "linux") {
    try {
      return processIdentityFromLinuxStat(
        readFileSync(`/proc/${pid}/stat`, "utf8"),
        readFileSync("/proc/sys/kernel/random/boot_id", "utf8"),
      );
    } catch {
      return null;
    }
  }
  if (process.platform !== "win32") {
    return null;
  }
  let powershellPath: string;
  try {
    powershellPath = resolveWindowsPowerShellPath(process.env.SystemRoot);
  } catch {
    return null;
  }
  const result = spawnSync(
    powershellPath,
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks.ToString()`,
    ],
    { encoding: "utf8", timeout: 1_000, windowsHide: true },
  );
  const ticks = result.status === 0 ? result.stdout.trim() : "";
  return /^\d+$/u.test(ticks) ? `windows:${ticks}` : null;
}

export function readPreciseDarwinIdentity(pid: number): string | null {
  if (process.platform === "darwin") {
    const options = {
      encoding: "utf8" as const,
      env: darwinProcessIdentityEnvironment(process.env),
      maxBuffer: 512 * 1024,
      timeout: 3_000,
    };
    const bootTime = spawnSync("/usr/sbin/sysctl", ["-n", "kern.boottime"], options);
    const processDetails = spawnSync("/usr/bin/vmmap", ["-summary", String(pid)], options);
    return bootTime.status === 0 && processDetails.status === 0
      ? preciseDarwinIdentity(processDetails.stdout, bootTime.stdout)
      : null;
  }
  return null;
}
