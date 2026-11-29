/** IPC handlers for the renderer. Every channel here is mirrored in preload.ts. */
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";
import { SUPPORTED_EXTENSIONS } from "../src/core/ffmpeg-args";
import type { PrepareResult, ProbeResult } from "../src/core/ipc-types";
import { needsEditCopy } from "../src/core/proxy";
import { createEditCopy } from "./media/edit-copy";
import { probeFile } from "./media/probe";
import { SerialQueue } from "./media/queue";
import { CancelledError } from "./media/run";
import { allowedMediaPaths } from "./protocols";

const conversions = new SerialQueue();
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
      const cacheDir = path.join(app.getPath("userData"), "cache", "edit-copies");
      const editPath = await conversions.push(() =>
        createEditCopy(filePath, probe, cacheDir, {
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

  ipcMain.handle("media:cancel", (_event, jobId: unknown) => {
    if (typeof jobId === "string") jobs.get(jobId)?.abort();
  });
}
