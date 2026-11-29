/**
 * Format seconds as `mm:ss.ff`, where `ff` is the frame number within the
 * second at the given frame rate. Negative or non-finite input is treated as 0.
 */
export function formatTimecode(seconds: number, fps: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  // Round to the nearest frame first so 0.9999s at 30fps doesn't show 00:00.30.
  const totalFrames = Math.round(safe * fps);
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const s = totalSeconds % 60;
  const m = Math.floor(totalSeconds / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(m)}:${pad(s)}.${pad(frames)}`;
}
