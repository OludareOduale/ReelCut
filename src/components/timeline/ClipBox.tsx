"use client";

import { removeAsset } from "@/core/project";
import { formatTimecode } from "@/core/time";
import { clipDuration } from "@/core/timeline";
import type { Clip, MediaAsset, MediaRuntime } from "@/core/types";
import { cancelPrepare, retryPrepare } from "@/lib/import-media";
import { useEditor } from "@/store/editor";
import { VIDEO_H, VIDEO_TOP } from "./layout";

/** DOM layer for one clip: border, label and import status. Thumbnails/waveform are on the canvas below. */
export function ClipBox({
  clip,
  asset,
  runtime,
  left,
  width,
  fps,
}: {
  clip: Clip;
  asset: MediaAsset;
  runtime?: MediaRuntime;
  left: number;
  width: number;
  fps: number;
}) {
  const edit = useEditor((s) => s.edit);
  const status = runtime?.status ?? "probing";
  const progress = Math.round((runtime?.progress ?? 0) * 100);

  return (
    <div
      className={`absolute overflow-hidden rounded-[3px] border ${
        status === "error" ? "border-red-500/80" : "border-accent/70"
      }`}
      style={{ left, width, top: VIDEO_TOP, height: VIDEO_H }}
      data-status={status}
      data-clip-id={clip.id}
      title={asset.originalPath}
    >
      {width > 40 && (
        <div className="absolute left-0 top-0 flex max-w-full items-center gap-1.5 rounded-br bg-black/65 px-1.5 py-0.5 text-[10px] leading-tight">
          <span className="truncate font-medium">{asset.name}</span>
          <span className="shrink-0 font-mono text-muted">{formatTimecode(clipDuration(clip), fps)}</span>
        </div>
      )}

      {status === "converting" && (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-black/70 px-1.5 py-1 text-[10px]">
          <span className="text-muted" title={runtime?.reasons?.join(", ")}>
            Converting
          </span>
          <div className="h-1 flex-1 overflow-hidden rounded bg-white/10">
            <div className="h-full bg-accent transition-[width]" style={{ width: `${progress}%` }} />
          </div>
          <span className="tabular-nums text-muted">{progress}%</span>
          <button type="button" className="text-muted hover:text-fg" onClick={() => cancelPrepare(asset.id)}>
            Cancel
          </button>
        </div>
      )}

      {status === "probing" && (
        <div className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-1 text-[10px] text-muted">Reading file…</div>
      )}

      {status === "error" && (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-red-950/90 px-1.5 py-1 text-[10px]">
          <span className="truncate text-red-300" title={runtime?.error}>
            {runtime?.error ?? "Error"}
          </span>
          <button
            type="button"
            className="ml-auto shrink-0 text-muted hover:text-fg"
            onClick={() => retryPrepare(asset.id, asset.originalPath)}
          >
            Retry
          </button>
          <button
            type="button"
            className="shrink-0 text-muted hover:text-fg"
            onClick={() => edit((p) => removeAsset(p, asset.id))}
          >
            Remove
          </button>
        </div>
      )}
    </div>
  );
}
