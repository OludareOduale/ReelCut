import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { AnalyzeResult, PrepareResult, ProbeResult } from "../src/core/ipc-types";
import type { RecentProject } from "../src/core/recents";
import type { MenuCommand } from "./menu";
import type { FinishResult } from "./export";
import type { OpenResult, SaveResult } from "./project";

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

  // ---- export
  chooseExportPath: (defaultName: string): Promise<string | null> => ipcRenderer.invoke("export:chooseOutput", defaultName),
  beginExport: (): Promise<string> => ipcRenderer.invoke("export:begin"),
  writeExportChunk: (id: string, position: number, data: Uint8Array): Promise<void> =>
    ipcRenderer.invoke("export:write", id, position, data),
  finishExport: (
    id: string,
    plan: { outputPath: string; mediaInputs: string[]; audioFilter: string; durationSec: number },
  ): Promise<FinishResult> => ipcRenderer.invoke("export:finish", id, plan),
  abortExport: (id: string): Promise<void> => ipcRenderer.invoke("export:abort", id),
  onMuxProgress: (callback: (id: string, fraction: number) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, id: string, fraction: number) => callback(id, fraction);
    ipcRenderer.on("export:muxProgress", listener);
    return () => ipcRenderer.removeListener("export:muxProgress", listener);
  },
  showInFolder: (p: string): Promise<void> => ipcRenderer.invoke("shell:showItem", p),
  openFile: (p: string): Promise<void> => ipcRenderer.invoke("shell:openPath", p),

  // ---- projects
  saveProject: (opts: { path: string | null; json: string; name: string; saveAs?: boolean }): Promise<SaveResult> =>
    ipcRenderer.invoke("project:save", opts),
  openProject: (path?: string): Promise<OpenResult> => ipcRenderer.invoke("project:open", path),
  recentProjects: (): Promise<(RecentProject & { exists: boolean })[]> => ipcRenderer.invoke("project:recents"),
  autosave: (projectPath: string | null, json: string): Promise<boolean> => ipcRenderer.invoke("project:autosave", projectPath, json),
  findAutosave: (projectPath: string | null): Promise<{ json: string; savedAt: number } | null> =>
    ipcRenderer.invoke("project:findAutosave", projectPath),
  clearAutosave: (projectPath: string | null): Promise<void> => ipcRenderer.invoke("project:clearAutosave", projectPath),
  filesExist: (paths: string[]): Promise<boolean[]> => ipcRenderer.invoke("fs:exists", paths),
  chooseRelinkFile: (name: string): Promise<string | null> => ipcRenderer.invoke("dialog:relink", name),
  /** 0 = save, 1 = discard, 2 = cancel */
  askUnsavedChanges: (name: string): Promise<number> => ipcRenderer.invoke("dialog:unsavedChanges", name),
  /** 0 = recover, 1 = discard */
  askRecover: (savedAt: number): Promise<number> => ipcRenderer.invoke("dialog:recover", savedAt),
  setDirty: (dirty: boolean): void => ipcRenderer.send("app:setDirty", dirty),
  closeNow: (): void => ipcRenderer.send("app:closeNow"),
  onCloseRequested: (callback: () => void): (() => void) => {
    const listener = () => callback();
    ipcRenderer.on("app:closeRequested", listener);
    return () => ipcRenderer.removeListener("app:closeRequested", listener);
  },
  onMenuCommand: (callback: (command: MenuCommand) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, command: MenuCommand) => callback(command);
    ipcRenderer.on("menu:command", listener);
    return () => ipcRenderer.removeListener("menu:command", listener);
  },

  /** Subscribe to conversion progress (0..1). Returns an unsubscribe function. */
  onPrepareProgress: (callback: (jobId: string, fraction: number) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, jobId: string, fraction: number) => callback(jobId, fraction);
    ipcRenderer.on("media:progress", listener);
    return () => ipcRenderer.removeListener("media:progress", listener);
  },
};

contextBridge.exposeInMainWorld("reelcut", api);

export type ReelcutApi = typeof api;
