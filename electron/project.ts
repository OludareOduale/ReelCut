/** Project files, recents and autosave. Every channel here is mirrored in preload.ts. */
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  AUTOSAVE_SUFFIX,
  PROJECT_EXTENSION,
  addRecent,
  parseRecents,
  projectNameFromPath,
  removeRecent,
  safeFileName,
  withProjectExtension,
  type RecentProject,
} from "../src/core/recents";
import { SUPPORTED_EXTENSIONS } from "../src/core/ffmpeg-args";

const recentsFile = () => path.join(app.getPath("userData"), "recents.json");
/** Autosave location for projects that have never been saved. */
const untitledAutosave = () => path.join(app.getPath("userData"), "autosave", `untitled${PROJECT_EXTENSION}${AUTOSAVE_SUFFIX}`);
const autosavePathFor = (projectPath: string | null) => (projectPath ? projectPath + AUTOSAVE_SUFFIX : untitledAutosave());

async function writeAtomic(file: string, data: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, data, "utf8");
  await fs.rename(tmp, file);
}

async function readRecents(): Promise<RecentProject[]> {
  try {
    return parseRecents(JSON.parse(await fs.readFile(recentsFile(), "utf8")));
  } catch {
    return [];
  }
}

async function rememberRecent(projectPath: string): Promise<void> {
  const list = addRecent(await readRecents(), { path: projectPath, name: projectNameFromPath(projectPath), openedAt: Date.now() });
  await writeAtomic(recentsFile(), JSON.stringify(list, null, 2));
}

async function mtime(p: string): Promise<number | null> {
  try {
    return (await fs.stat(p)).mtimeMs;
  } catch {
    return null;
  }
}

const winOf = (e: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender) ?? undefined;
const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

export type SaveResult = { ok: true; path: string } | { ok: false; cancelled: boolean; error?: string };
export type OpenResult = { ok: true; path: string; json: string } | { ok: false; cancelled: boolean; error?: string };

export function registerProjectIpc(): void {
  ipcMain.handle("project:save", async (e, opts: { path: string | null; json: string; name: string; saveAs?: boolean }): Promise<SaveResult> => {
    let target = opts.path;
    if (!target || opts.saveAs) {
      const win = winOf(e);
      const dialogOpts: Electron.SaveDialogOptions = {
        title: "Save project",
        defaultPath: target ?? path.join(app.getPath("documents"), safeFileName(opts.name) + PROJECT_EXTENSION),
        filters: [{ name: "ReelCut project", extensions: [PROJECT_EXTENSION.slice(1)] }],
      };
      const r = win ? await dialog.showSaveDialog(win, dialogOpts) : await dialog.showSaveDialog(dialogOpts);
      if (r.canceled || !r.filePath) return { ok: false, cancelled: true };
      target = withProjectExtension(r.filePath);
    }
    try {
      await writeAtomic(target, opts.json);
      await rememberRecent(target);
      // A successful save makes autosaves for this project (and the untitled one) obsolete.
      await fs.rm(autosavePathFor(target), { force: true });
      if (!opts.path) await fs.rm(untitledAutosave(), { force: true });
      return { ok: true, path: target };
    } catch (err) {
      return { ok: false, cancelled: false, error: errorMessage(err) };
    }
  });

  ipcMain.handle("project:open", async (e, requested?: string): Promise<OpenResult> => {
    let target = requested;
    if (!target) {
      const win = winOf(e);
      const opts: Electron.OpenDialogOptions = {
        title: "Open project",
        properties: ["openFile"],
        filters: [{ name: "ReelCut project", extensions: [PROJECT_EXTENSION.slice(1)] }],
      };
      const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      if (r.canceled || !r.filePaths[0]) return { ok: false, cancelled: true };
      target = r.filePaths[0];
    }
    try {
      const json = await fs.readFile(target, "utf8");
      await rememberRecent(target);
      return { ok: true, path: target, json };
    } catch (err) {
      if (requested) {
        // Drop unreadable entries from the recents list.
        await writeAtomic(recentsFile(), JSON.stringify(removeRecent(await readRecents(), requested), null, 2)).catch(() => undefined);
      }
      return { ok: false, cancelled: false, error: errorMessage(err) };
    }
  });

  ipcMain.handle("project:recents", async () => {
    const list = await readRecents();
    return Promise.all(list.map(async (r) => ({ ...r, exists: (await mtime(r.path)) !== null })));
  });

  ipcMain.handle("project:autosave", async (_e, projectPath: string | null, json: string) => {
    try {
      await writeAtomic(autosavePathFor(projectPath), json);
      return true;
    } catch {
      return false;
    }
  });

  /** An autosave that is newer than the project file (or any untitled autosave), if there is one. */
  ipcMain.handle("project:findAutosave", async (_e, projectPath: string | null) => {
    const auto = autosavePathFor(projectPath);
    const autoTime = await mtime(auto);
    if (autoTime === null) return null;
    const projectTime = projectPath ? await mtime(projectPath) : null;
    if (projectTime !== null && projectTime >= autoTime) return null;
    try {
      return { json: await fs.readFile(auto, "utf8"), savedAt: autoTime };
    } catch {
      return null;
    }
  });

  ipcMain.handle("project:clearAutosave", async (_e, projectPath: string | null) => {
    await fs.rm(autosavePathFor(projectPath), { force: true });
  });

  ipcMain.handle("fs:exists", async (_e, paths: unknown) => {
    if (!Array.isArray(paths)) return [];
    return Promise.all(paths.map(async (p) => typeof p === "string" && (await mtime(p)) !== null));
  });

  ipcMain.handle("dialog:relink", async (e, name: string) => {
    const win = winOf(e);
    const opts: Electron.OpenDialogOptions = {
      title: `Find "${name}"`,
      properties: ["openFile"],
      filters: [{ name: "Videos", extensions: SUPPORTED_EXTENSIONS.map((x) => x.slice(1)) }],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });

  /** 0 = save, 1 = discard, 2 = cancel. */
  ipcMain.handle("dialog:unsavedChanges", async (e, name: string) => {
    const opts: Electron.MessageBoxOptions = {
      type: "warning",
      buttons: ["Save", "Don't Save", "Cancel"],
      defaultId: 0,
      cancelId: 2,
      message: `Save changes to "${name}"?`,
      detail: "Your changes will be lost if you don't save them.",
    };
    const win = winOf(e);
    const r = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
    return r.response;
  });

  /** 0 = recover, 1 = discard. */
  ipcMain.handle("dialog:recover", async (e, savedAt: number) => {
    const opts: Electron.MessageBoxOptions = {
      type: "question",
      buttons: ["Recover", "Discard"],
      defaultId: 0,
      cancelId: 1,
      message: "Recover unsaved changes?",
      detail: `ReelCut found changes autosaved at ${new Date(savedAt).toLocaleString()} that were not saved.`,
    };
    const win = winOf(e);
    const r = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
    return r.response;
  });
}
