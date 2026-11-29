import { probeArgs } from "../../src/core/ffmpeg-args";
import { ProbeError, parseFfprobe, type ProbeInfo } from "../../src/core/proxy";
import { ffprobePath } from "./binaries";
import { lastErrorLine, run } from "./run";

export async function probeFile(inputPath: string): Promise<ProbeInfo> {
  const result = await run(ffprobePath(), probeArgs(inputPath));
  if (result.code !== 0) {
    throw new ProbeError(`Could not read this file (${lastErrorLine(result.stderr)}).`);
  }
  let json: unknown;
  try {
    json = JSON.parse(result.stdout);
  } catch {
    throw new ProbeError("Could not read this file (unexpected ffprobe output).");
  }
  return parseFfprobe(json);
}
