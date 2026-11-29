import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { AnalyzeResult, PrepareResult, ProbeResult } from "../src/core/ipc-types";

/**
 * The only bridge between the sandboxed renderer and Node/Electron.
 * Keep this surface small. Sandboxed preloads can't load local modules at runtime,
 * so only `import type` from project files is allowed here.
 */
const api = {
  platform: process.platform,

  /** Absolute path of a file dropped onto the window. */
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  /** Native "Import videos" dialog. Resolves to [] if cancelled. */
  openMediaDialog: (): Promise<string[]> => ipcRenderer.invoke("dialog:openMedia"),

  /** Read a file's metadata with ffprobe and decide whether it needs an edit copy. */
  probeMedia: (filePath: string): Promise<ProbeResult> => ipcRenderer.invoke("media:probe", filePath),

  /** Make the file playable: returns its own path or the path of a cached edit copy. */
  prepareMedia: (jobId: string, filePath: string): Promise<PrepareResult> =>
    ipcRenderer.invoke("media:prepare", jobId, filePath),

  /** Generate (or load cached) timeline thumbnails and waveform peaks for a prepared file. */
  analyzeMedia: (editPath: string): Promise<AnalyzeResult> => ipcRenderer.invoke("media:analyze", editPath),

  cancelPrepare: (jobId: string): Promise<void> => ipcRenderer.invoke("media:cancel", jobId),

  /** Subscribe to conversion progress (0..1). Returns an unsubscribe function. */
  onPrepareProgress: (callback: (jobId: string, fraction: number) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, jobId: string, fraction: number) => callback(jobId, fraction);
    ipcRenderer.on("media:progress", listener);
    return () => ipcRenderer.removeListener("media:progress", listener);
  },
};

contextBridge.exposeInMainWorld("reelcut", api);

export type ReelcutApi = typeof api;
