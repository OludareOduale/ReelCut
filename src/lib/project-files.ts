/**
 * New / open / save / autosave / recovery / relink flows for .reelcut projects.
 * The Electron main process does the file I/O and dialogs (see electron/project.ts).
 */
import { createProject, deserialize, findMissingAssets, serialize } from "@/core/project";
import { effectiveFps } from "@/core/proxy";
import { projectNameFromPath } from "@/core/recents";
import type { Project } from "@/core/types";
import { useEditor } from "@/store/editor";
import { fileName, prepareAsset } from "./import-media";

export const MISSING_MEDIA = "File missing";
export const AUTOSAVE_INTERVAL_MS = 30_000;

const api = () => window.reelcut;
const isDirty = () => {
  const s = useEditor.getState();
  return s.history.present !== s.savedProject;
};

/**
 * If there are unsaved changes, ask to save them. Resolves to true when it's OK to
 * continue (saved or discarded), false when the user cancelled.
 */
export async function confirmDiscard(): Promise<boolean> {
  const bridge = api();
  if (!bridge || !isDirty()) return true;
  const choice = await bridge.askUnsavedChanges(useEditor.getState().history.present.name);
  if (choice === 2) return false;
  if (choice === 0) return saveProject(false);
  await bridge.clearAutosave(useEditor.getState().projectPath);
  return true;
}

export async function newProject(): Promise<void> {
  if (!(await confirmDiscard())) return;
  useEditor.getState().loadProject(createProject(), null, true);
}

/** Save (or Save As). Returns true on success. */
export async function saveProject(saveAs: boolean): Promise<boolean> {
  const bridge = api();
  const s = useEditor.getState();
  if (!bridge) {
    s.pushToast("error", "Saving needs the desktop app.");
    return false;
  }
  const present = s.history.present;
  const result = await bridge.saveProject({ path: s.projectPath, json: serialize(present), name: present.name, saveAs });
  if (!result.ok) {
    if (!result.cancelled) s.pushToast("error", `Could not save: ${result.error ?? "unknown error"}`);
    return false;
  }
  const name = projectNameFromPath(result.path);
  const saved = present.name === name ? present : { ...present, name };
  if (saved !== present) {
    // The file name is the project name; store it (re-save so the file matches).
    await bridge.saveProject({ path: result.path, json: serialize(saved), name });
  }
  useEditor.getState().markSaved(result.path, saved);
  useEditor.getState().pushToast("info", `Saved ${fileName(result.path)}`);
  return true;
}

/** Open a project from `path`, or ask for one. */
export async function openProject(path?: string): Promise<void> {
  const bridge = api();
  const s = useEditor.getState();
  if (!bridge) return;
  if (!(await confirmDiscard())) return;
  const result = await bridge.openProject(path);
  if (!result.ok) {
    if (!result.cancelled) s.pushToast("error", `Could not open the project: ${result.error ?? "unknown error"}`);
    return;
  }
  let project: Project;
  try {
    project = deserialize(result.json);
  } catch (err) {
    s.pushToast("error", err instanceof Error ? err.message : String(err));
    return;
  }
  let clean = true;
  const auto = await bridge.findAutosave(result.path);
  if (auto && (await bridge.askRecover(auto.savedAt)) === 0) {
    try {
      project = deserialize(auto.json);
      clean = false;
    } catch {
      s.pushToast("error", "The autosaved copy could not be read; opened the saved version.");
    }
  }
  await loadAndPrepare(project, result.path, clean);
}

/** On launch: offer to recover an autosave of a never-saved project. */
export async function recoverUntitledOnLaunch(): Promise<void> {
  const bridge = api();
  if (!bridge) return;
  const auto = await bridge.findAutosave(null);
  if (!auto) return;
  if ((await bridge.askRecover(auto.savedAt)) !== 0) {
    await bridge.clearAutosave(null);
    return;
  }
  try {
    await loadAndPrepare(deserialize(auto.json), null, false);
  } catch {
    useEditor.getState().pushToast("error", "The autosaved project could not be read.");
  }
}

async function loadAndPrepare(project: Project, path: string | null, clean: boolean): Promise<void> {
  const bridge = api()!;
  const s = useEditor.getState();
  s.loadProject(project, path, clean);
  const existence = await bridge.filesExist(project.assets.map((a) => a.originalPath));
  const exists = new Map(project.assets.map((a, i) => [a.originalPath, existence[i]]));
  const missing = findMissingAssets(project, (p) => exists.get(p) === true);
  for (const asset of missing) s.setMedia(asset.id, { status: "error", error: MISSING_MEDIA });
  if (missing.length) {
    s.pushToast("error", `${missing.length} video file(s) could not be found. Use Relink… on the red clips.`);
  }
  for (const asset of project.assets) {
    if (!missing.includes(asset)) void prepareAsset(asset.id, asset.originalPath);
  }
}

/** Point a missing asset at a new file. */
export async function relinkAsset(assetId: string): Promise<void> {
  const bridge = api();
  const s = useEditor.getState();
  const asset = s.history.present.assets.find((a) => a.id === assetId);
  if (!bridge || !asset) return;
  const newPath = await bridge.chooseRelinkFile(asset.name);
  if (!newPath) return;
  const probe = await bridge.probeMedia(newPath);
  if (!probe.ok) {
    s.pushToast("error", `${fileName(newPath)}: ${probe.error}`);
    return;
  }
  const needed = Math.max(0, ...s.history.present.clips.filter((c) => c.assetId === assetId).map((c) => c.outSec));
  if (probe.probe.durationSec + 0.05 < needed) {
    s.pushToast("error", `${fileName(newPath)} is shorter than the clips that use it; pick the original file.`);
    return;
  }
  s.edit((p) => ({
    ...p,
    assets: p.assets.map((a) =>
      a.id === assetId
        ? {
            ...a,
            originalPath: newPath,
            name: fileName(newPath),
            durationSec: probe.probe.durationSec,
            width: probe.probe.width,
            height: probe.probe.height,
            fps: effectiveFps(probe.probe),
            hasAudio: probe.probe.hasAudio,
          }
        : a,
    ),
  }));
  await prepareAsset(assetId, newPath);
}

/** Write an autosave if there are unsaved changes. */
export async function autosaveNow(): Promise<void> {
  const bridge = api();
  if (!bridge || !isDirty()) return;
  const s = useEditor.getState();
  await bridge.autosave(s.projectPath, serialize(s.history.present));
}

/** Window close requested by the OS while dirty. */
export async function handleCloseRequest(): Promise<void> {
  if (await confirmDiscard()) api()?.closeNow();
}
