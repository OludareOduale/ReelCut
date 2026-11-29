/** IPC handlers for the renderer. Every channel here is mirrored in preload.ts. */
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";
import { SUPPORTED_EXTENSIONS } from "../src/core/ffmpeg-args";
import type { AnalyzeResult, PrepareResult, ProbeResult } from "../src/core/ipc-types";
import { needsEditCopy } from "../src/core/proxy";
import { generatePeaks, generateThumbnails } from "./media/analyze";
import { createEditCopy } from "./media/edit-copy";
import { probeFile } from "./media/probe";
import { SerialQueue } from "./media/queue";
import { CancelledError } from "./media/run";
import { allowedMediaPaths } from "./protocols";

const conversions = new SerialQueue();
const analyses = new SerialQueue();

function cacheDir(kind: string): string {
  return path.join(app.getPath("userData"), "cache", kind);
}
const jobs = new Map<string, AbortController>();

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Resolves to the path when it is an absolute path to an existing file, else null. */
async function existingFile(p: unknown): Promise<string | null> {
  if (typeof p !== "string" || !path.isAbsolute(p)) return null;
  try {
    return (await fs.stat(p)).isFile() ? p : null;
  } catch {
    return null;
  }
}

export function registerIpc(): void {
  ipcMain.handle("dialog:openMedia", async (event): Promise<string[]> => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: "Import videos",
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Videos", extensions: SUPPORTED_EXTENSIONS.map((e) => e.slice(1)) }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle("media:probe", async (_event, rawPath: unknown): Promise<ProbeResult> => {
    const filePath = await existingFile(rawPath);
    if (!filePath) return { ok: false, error: "File not found." };
    try {
      const probe = await probeFile(filePath);
      allowedMediaPaths.add(filePath);
      return { ok: true, probe, editCopy: needsEditCopy(probe) };
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  });

  ipcMain.handle("media:prepare", async (event, jobId: unknown, rawPath: unknown): Promise<PrepareResult> => {
    const filePath = await existingFile(rawPath);
    if (typeof jobId !== "string" || !filePath) {
      return { ok: false, error: "File not found.", cancelled: false };
    }
    const controller = new AbortController();
    jobs.set(jobId, controller);
    try {
      const probe = await probeFile(filePath);
      allowedMediaPaths.add(filePath);
      if (!needsEditCopy(probe).needed) return { ok: true, editPath: filePath };
      const editPath = await conversions.push(() =>
        createEditCopy(filePath, probe, cacheDir("edit-copies"), {
          signal: controller.signal,
          onProgress: (fraction) => {
            if (!event.sender.isDestroyed()) event.sender.send("media:progress", jobId, fraction);
          },
        }),
      );
      allowedMediaPaths.add(editPath);
      return { ok: true, editPath };
    } catch (err) {
      const cancelled = err instanceof CancelledError;
      return { ok: false, error: cancelled ? "Cancelled" : errorMessage(err), cancelled };
    } finally {
      jobs.delete(jobId);
    }
  });

  /** Thumbnail sprite + waveform peaks for a playable file (original or edit copy). */
  ipcMain.handle("media:analyze", async (_event, editPath: unknown): Promise<AnalyzeResult> => {
    // Only files that were already imported/prepared may be analysed.
    if (typeof editPath !== "string" || !allowedMediaPaths.has(editPath)) {
      return { ok: false, error: "Unknown media file." };
    }
    try {
      return await analyses.push(async () => {
        const probe = await probeFile(editPath);
        const [thumbnails, peaks] = await Promise.all([
          generateThumbnails(editPath, probe, cacheDir("thumbnails")),
          generatePeaks(editPath, probe.hasAudio, cacheDir("peaks")),
        ]);
        allowedMediaPaths.add(thumbnails.path);
        if (peaks) allowedMediaPaths.add(peaks.path);
        return { ok: true as const, thumbnails, peaks };
      });
    } catch (err) {
      return { ok: false, error: errorMessage(err) };
    }
  });

  ipcMain.handle("media:cancel", (_event, jobId: unknown) => {
    if (typeof jobId === "string") jobs.get(jobId)?.abort();
  });
}
