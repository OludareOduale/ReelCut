"use client";

import { removeAsset } from "@/core/project";
import { formatTimecode } from "@/core/time";
import { clipDuration } from "@/core/timeline";
import type { Clip, MediaAsset, MediaRuntime } from "@/core/types";
import { cancelPrepare, retryPrepare } from "@/lib/import-media";
import { useEditor, useProject } from "@/store/editor";

const PX_PER_SEC = 12;
const MIN_WIDTH = 140;

/** Simple clip strip with import status. Replaced by the full timeline in F3. */
export function ClipList() {
  const project = useProject();
  const media = useEditor((s) => s.media);

  if (!project.clips.length) {
    return (
      <div className="mt-3 flex h-20 items-center justify-center rounded border border-dashed border-border text-sm text-muted">
        No clips yet
      </div>
    );
  }
  return (
    <div className="mt-3 flex gap-1 overflow-x-auto pb-2" data-testid="clip-list">
      {project.clips.map((clip) => {
        const asset = project.assets.find((a) => a.id === clip.assetId);
        return asset ? <ClipBlock key={clip.id} clip={clip} asset={asset} runtime={media[asset.id]} fps={project.fps} /> : null;
      })}
    </div>
  );
}

function ClipBlock({ clip, asset, runtime, fps }: { clip: Clip; asset: MediaAsset; runtime?: MediaRuntime; fps: number }) {
  const edit = useEditor((s) => s.edit);
  const status = runtime?.status ?? "probing";
  const width = Math.max(MIN_WIDTH, clipDuration(clip) * PX_PER_SEC);

  return (
    <div
      className={`flex h-20 shrink-0 flex-col justify-between rounded border px-2 py-1.5 text-xs ${
        status === "error" ? "border-red-500/60 bg-red-950/40" : "border-accent/50 bg-accent/15"
      }`}
      style={{ width }}
      data-status={status}
      title={asset.originalPath}
    >
      <div className="truncate font-medium">{asset.name}</div>
      <div className="font-mono text-muted">{formatTimecode(clipDuration(clip), fps)}</div>
      {status === "converting" && (
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded bg-black/40" title={runtime?.reasons?.join(", ")}>
            <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.round((runtime?.progress ?? 0) * 100)}%` }} />
          </div>
          <span className="tabular-nums text-muted">{Math.round((runtime?.progress ?? 0) * 100)}%</span>
          <button type="button" className="text-muted hover:text-fg" onClick={() => cancelPrepare(asset.id)}>
            Cancel
          </button>
        </div>
      )}
      {status === "error" && (
        <div className="flex items-center gap-2">
          <span className="truncate text-red-300" title={runtime?.error}>
            {runtime?.error ?? "Error"}
          </span>
          <button type="button" className="ml-auto text-muted hover:text-fg" onClick={() => retryPrepare(asset.id, asset.originalPath)}>
            Retry
          </button>
          <button type="button" className="text-muted hover:text-fg" onClick={() => edit((p) => removeAsset(p, asset.id))}>
            Remove
          </button>
        </div>
      )}
      {status === "ready" && <div className="text-muted">{runtime?.reasons?.length ? "Edit copy ready" : "Ready"}</div>}
    </div>
  );
}
