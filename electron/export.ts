/**
 * Export sink. The renderer encodes the video (WebCodecs + mediabunny) and streams
 * the MP4 bytes here; then native ffmpeg mixes the audio, copies the video and writes
 * the final fast-start MP4. Every channel here is mirrored in preload.ts.
 */
import { app, BrowserWindow, dialog, ipcMain, shell } from "electron";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { buildMuxArgs } from "../src/core/export-plan";
import { parseProgress } from "../src/core/ffmpeg-args";
import { ffmpegPath } from "./media/binaries";
import { CancelledError, lastErrorLine, run } from "./media/run";
import { allowedMediaPaths } from "./protocols";

interface Job {
  dir: string;
  videoPath: string;
  file: fs.FileHandle;
  controller: AbortController;
  outputPartial?: string;
}

const jobs = new Map<string, Job>();
/** Output paths the user picked in the save dialog (the renderer can't write anywhere else). */
const approvedOutputs = new Set<string>();

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function cleanup(id: string): Promise<void> {
  const job = jobs.get(id);
  if (!job) return;
  jobs.delete(id);
  await job.file.close().catch(() => undefined);
  await fs.rm(job.dir, { recursive: true, force: true }).catch(() => undefined);
  if (job.outputPartial) await fs.rm(job.outputPartial, { force: true }).catch(() => undefined);
}

export type FinishResult = { ok: true; outputPath: string } | { ok: false; cancelled: boolean; error: string };

export function registerExportIpc(): void {
  ipcMain.handle("export:chooseOutput", async (e, defaultName: string): Promise<string | null> => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const opts: Electron.SaveDialogOptions = {
      title: "Export MP4",
      defaultPath: path.join(app.getPath("videos"), `${defaultName}.mp4`),
      filters: [{ name: "MP4 video", extensions: ["mp4"] }],
    };
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (r.canceled || !r.filePath) return null;
    const out = r.filePath.toLowerCase().endsWith(".mp4") ? r.filePath : `${r.filePath}.mp4`;
    approvedOutputs.add(out);
    return out;
  });

  ipcMain.handle("export:begin", async (): Promise<string> => {
    const id = randomUUID();
    const dir = path.join(app.getPath("userData"), "cache", "exports", id);
    await fs.mkdir(dir, { recursive: true });
    const videoPath = path.join(dir, "video.mp4");
    const file = await fs.open(videoPath, "w+");
    jobs.set(id, { dir, videoPath, file, controller: new AbortController() });
    return id;
  });

  /** Write muxer output at the given byte offset (the muxer seeks back to patch headers). */
  ipcMain.handle("export:write", async (_e, id: string, position: number, data: Uint8Array) => {
    const job = jobs.get(id);
    if (!job) throw new Error("Export job not found");
    await job.file.write(data, 0, data.byteLength, position);
  });

  ipcMain.handle(
    "export:finish",
    async (
      e,
      id: string,
      plan: { outputPath: string; mediaInputs: string[]; audioFilter: string; durationSec: number },
    ): Promise<FinishResult> => {
      const job = jobs.get(id);
      if (!job) return { ok: false, cancelled: false, error: "Export job not found" };
      if (!approvedOutputs.has(plan.outputPath)) return { ok: false, cancelled: false, error: "Output path was not chosen in the save dialog" };
      if (!plan.mediaInputs.every((p) => allowedMediaPaths.has(p))) {
        return { ok: false, cancelled: false, error: "Unknown media file in export" };
      }
      try {
        await job.file.close();
        let filterScriptPath: string | null = null;
        if (plan.audioFilter) {
          filterScriptPath = path.join(job.dir, "audio-filter.txt");
          await fs.writeFile(filterScriptPath, plan.audioFilter, "utf8");
        }
        job.outputPartial = `${plan.outputPath}.part`;
        const args = buildMuxArgs({
          videoPath: job.videoPath,
          mediaInputs: plan.mediaInputs,
          filterScriptPath,
          outputPath: job.outputPartial,
          durationSec: plan.durationSec,
        });
        const result = await run(ffmpegPath(), args, {
          signal: job.controller.signal,
          onStdout: (chunk) => {
            const { outTimeSec } = parseProgress(chunk);
            if (outTimeSec !== undefined && !e.sender.isDestroyed()) {
              e.sender.send("export:muxProgress", id, Math.min(1, outTimeSec / Math.max(plan.durationSec, 0.001)));
            }
          },
        });
        if (result.code !== 0) throw new Error(`Final mux failed (${lastErrorLine(result.stderr)})`);
        await fs.rename(job.outputPartial, plan.outputPath);
        job.outputPartial = undefined;
        return { ok: true, outputPath: plan.outputPath };
      } catch (err) {
        const cancelled = err instanceof CancelledError;
        return { ok: false, cancelled, error: cancelled ? "Cancelled" : errorMessage(err) };
      } finally {
        await cleanup(id);
      }
    },
  );

  ipcMain.handle("export:abort", async (_e, id: string) => {
    jobs.get(id)?.controller.abort();
    await cleanup(id);
  });

  ipcMain.handle("shell:showItem", (_e, p: string) => {
    if (approvedOutputs.has(p)) shell.showItemInFolder(p);
  });
  ipcMain.handle("shell:openPath", async (_e, p: string) => {
    if (approvedOutputs.has(p)) await shell.openPath(p);
  });
}
