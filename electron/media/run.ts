import { spawn } from "node:child_process";

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface BinaryRunResult {
  code: number | null;
  stdout: Buffer;
  stderr: string;
}

export class CancelledError extends Error {
  constructor() {
    super("Cancelled");
    this.name = "CancelledError";
  }
}

/**
 * Run a binary and collect its output. `onStdout` receives chunks as they arrive.
 * Aborting the signal kills the process and rejects with CancelledError.
 */
export function run(
  bin: string,
  args: string[],
  opts: { onStdout?: (chunk: string) => void; signal?: AbortSignal; maxStderr?: number } = {},
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new CancelledError());
    const child = spawn(bin, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    const maxStderr = opts.maxStderr ?? 64_000;
    const onAbort = () => child.kill("SIGKILL");
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (opts.onStdout) opts.onStdout(chunk);
      else stdout += chunk;
    });
    // Keep only the tail of stderr; ffmpeg can be very chatty.
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-maxStderr);
    });
    child.on("error", (err) => {
      opts.signal?.removeEventListener("abort", onAbort);
      reject(err);
    });
    child.on("close", (code) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (opts.signal?.aborted) reject(new CancelledError());
      else resolve({ code, stdout, stderr });
    });
  });
}

/** Run a binary and collect stdout as raw bytes (e.g. PCM audio). */
export function runBinary(bin: string, args: string[], opts: { signal?: AbortSignal } = {}): Promise<BinaryRunResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new CancelledError());
    const child = spawn(bin, args, { windowsHide: true });
    const chunks: Buffer[] = [];
    let stderr = "";
    const onAbort = () => child.kill("SIGKILL");
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-64_000);
    });
    child.on("error", (err) => {
      opts.signal?.removeEventListener("abort", onAbort);
      reject(err);
    });
    child.on("close", (code) => {
      opts.signal?.removeEventListener("abort", onAbort);
      if (opts.signal?.aborted) reject(new CancelledError());
      else resolve({ code, stdout: Buffer.concat(chunks), stderr });
    });
  });
}

/** Last meaningful line of ffmpeg stderr, for user-facing error messages. */
export function lastErrorLine(stderr: string): string {
  const lines = stderr.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.at(-1) ?? "unknown error";
}
