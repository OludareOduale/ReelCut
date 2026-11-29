/** Locations of the bundled ffmpeg/ffprobe binaries (from ffmpeg-static / ffprobe-static). */
import ffmpegStatic from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";

/** Packaged apps unpack native binaries next to app.asar; point at the unpacked copy. */
function unpacked(p: string): string {
  return p.replace(`app.asar`, `app.asar.unpacked`);
}

export function ffmpegPath(): string {
  if (!ffmpegStatic) throw new Error("ffmpeg binary is not available for this platform.");
  return unpacked(ffmpegStatic as unknown as string);
}

export function ffprobePath(): string {
  return unpacked(ffprobeStatic.path);
}
