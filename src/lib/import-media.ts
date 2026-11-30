/**
 * Import flow: probe each file (in order), add it to the timeline, then make it
 * playable (creating an edit copy in the background when needed).
 */
import { isSupportedMediaPath } from "@/core/ffmpeg-args";
import { createId } from "@/core/id";
import { appendMedia } from "@/core/project";
import { effectiveFps } from "@/core/proxy";
import type { MediaAsset } from "@/core/types";
import { useEditor } from "@/store/editor";

export function fileName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() || filePath;
}

let unsubscribeProgress: (() => void) | null = null;

function ensureProgressListener(): void {
  const api = window.reelcut;
  if (!api || unsubscribeProgress) return;
  unsubscribeProgress = api.onPrepareProgress((assetId, fraction) => {
    useEditor.getState().setMedia(assetId, { progress: fraction });
  });
}

export async function importPaths(paths: string[]): Promise<void> {
  const { pushToast, setMedia, edit } = useEditor.getState();
  const api = window.reelcut;
  if (!api) {
    pushToast("error", "Importing needs the desktop app. Run `npm run electron:dev`.");
    return;
  }
  ensureProgressListener();

  const unsupported = paths.filter((p) => !isSupportedMediaPath(p));
  if (unsupported.length) {
    pushToast("error", `Not a supported video (MP4, MOV, M4V, MKV): ${unsupported.map(fileName).join(", ")}`);
  }

  for (const filePath of paths.filter(isSupportedMediaPath)) {
    const name = fileName(filePath);
    const result = await api.probeMedia(filePath);
    if (!result.ok) {
      pushToast("error", `${name}: ${result.error}`);
      continue;
    }
    const { probe, editCopy } = result;
    const asset: MediaAsset = {
      id: createId(),
      originalPath: filePath,
      name,
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
      fps: effectiveFps(probe),
      hasAudio: probe.hasAudio,
    };
    setMedia(
      asset.id,
      editCopy.needed
        ? { status: "converting", progress: 0, reasons: editCopy.reasons }
        : { status: "ready", editPath: filePath },
    );
    edit((p) => appendMedia(p, asset, createId()));
    if (editCopy.needed) void prepare(asset.id, filePath);
    else void analyze(asset.id, filePath);
  }
}

/** Make an asset playable (edit copy if needed), then load its timeline thumbnails/waveform. */
export async function prepareAsset(assetId: string, filePath: string): Promise<void> {
  ensureProgressListener();
  useEditor.getState().setMedia(assetId, { status: "converting", progress: 0, error: undefined });
  await prepare(assetId, filePath);
}

async function prepare(assetId: string, filePath: string): Promise<void> {
  const api = window.reelcut;
  if (!api) return;
  const { setMedia, pushToast } = useEditor.getState();
  const result = await api.prepareMedia(assetId, filePath);
  if (result.ok) {
    setMedia(assetId, { status: "ready", editPath: result.editPath, progress: 1 });
    void analyze(assetId, result.editPath);
  } else {
    setMedia(assetId, { status: "error", error: result.error });
    if (!result.cancelled) pushToast("error", `${fileName(filePath)}: ${result.error}`);
  }
}

/** Load timeline thumbnails and waveform peaks. Failures only cost the visuals, so they are not fatal. */
async function analyze(assetId: string, editPath: string): Promise<void> {
  const api = window.reelcut;
  if (!api) return;
  const result = await api.analyzeMedia(editPath);
  if (result.ok) {
    useEditor.getState().setMedia(assetId, { thumbnails: result.thumbnails, peaks: result.peaks ?? undefined });
  } else {
    console.warn(`Timeline analysis failed for ${editPath}: ${result.error}`);
  }
}

export function cancelPrepare(assetId: string): void {
  void window.reelcut?.cancelPrepare(assetId);
}

/** Retry making a cancelled/failed asset playable. */
export function retryPrepare(assetId: string, filePath: string): void {
  useEditor.getState().setMedia(assetId, { status: "converting", progress: 0, error: undefined });
  void prepare(assetId, filePath);
}
