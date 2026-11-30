"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { SNAP_PX, snapTargets, trimTarget, type TrimEdge } from "@/core/edit-gestures";
import { removeAsset } from "@/core/project";
import { formatTimecode } from "@/core/time";
import { clipDuration, clipStartTimes, trimEnd, trimStart } from "@/core/timeline";
import type { Clip, MediaAsset, MediaRuntime } from "@/core/types";
import { cancelPrepare, retryPrepare } from "@/lib/import-media";
import { MISSING_MEDIA, relinkAsset } from "@/lib/project-files";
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
  onBodyPointerDown,
}: {
  clip: Clip;
  asset: MediaAsset;
  runtime?: MediaRuntime;
  left: number;
  width: number;
  fps: number;
  /** Pointer down on the clip body (selection / reorder drag). */
  onBodyPointerDown?: (e: ReactPointerEvent<HTMLDivElement>, clip: Clip) => void;
}) {
  const edit = useEditor((s) => s.edit);
  const selected = useEditor((s) => s.selection?.kind === "clip" && s.selection.id === clip.id);
  const status = runtime?.status ?? "probing";
  const progress = Math.round((runtime?.progress ?? 0) * 100);
  const [tip, setTip] = useState<{ text: string; edge: TrimEdge } | null>(null);
  const drag = useRef<{ edge: TrimEdge; startX: number; edgeSec: number; clip: Clip; clipStartSec: number; index: number } | null>(null);

  const onHandleDown = (edge: TrimEdge) => (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = useEditor.getState();
    const clips = s.history.present.clips;
    const index = clips.findIndex((c) => c.id === clip.id);
    if (index < 0) return;
    const clipStartSec = clipStartTimes(clips)[index];
    s.select({ kind: "clip", id: clip.id });
    drag.current = {
      edge,
      startX: e.clientX,
      edgeSec: edge === "start" ? clipStartSec : clipStartSec + clipDuration(clips[index]),
      clip: clips[index],
      clipStartSec,
      index,
    };
  };

  const onHandleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const s = useEditor.getState();
    const pps = s.pxPerSec;
    const r = trimTarget({
      edge: d.edge,
      clip: d.clip,
      clipStartSec: d.clipStartSec,
      pointerSec: d.edgeSec + (e.clientX - d.startX) / pps,
      assetDurationSec: asset.durationSec,
      // Alt disables snapping.
      snapTo: e.altKey ? [] : snapTargets(s.history.present.clips, d.index, s.playheadSec),
      snapThresholdSec: SNAP_PX / pps,
    });
    const key = `trim:${clip.id}:${e.pointerId}`;
    s.edit(
      (p) => ({
        ...p,
        clips:
          d.edge === "start"
            ? trimStart(p.clips, clip.id, r.inSec)
            : trimEnd(p.clips, clip.id, r.outSec, asset.durationSec),
      }),
      key,
    );
    setTip({ text: `${formatTimecode(r.outSec - r.inSec, fps)}${r.snapped !== null ? " · snapped" : ""}`, edge: d.edge });
  };

  const onHandleUp = () => {
    if (!drag.current) return;
    drag.current = null;
    setTip(null);
    useEditor.getState().endEdit();
  };

  const handle = (edge: TrimEdge) => (
    <div
      className={`absolute top-0 z-20 h-full w-2 cursor-ew-resize ${edge === "start" ? "left-0" : "right-0"} ${
        selected ? "bg-white/70" : "hover:bg-white/40"
      }`}
      onPointerDown={onHandleDown(edge)}
      onPointerMove={onHandleMove}
      onPointerUp={onHandleUp}
      onPointerCancel={onHandleUp}
      data-trim={edge}
      aria-label={edge === "start" ? "Trim start" : "Trim end"}
    />
  );

  return (
    <div
      className={`absolute overflow-visible rounded-[3px] border ${
        status === "error" ? "border-red-500/80" : selected ? "border-white ring-1 ring-white" : "border-accent/70"
      }`}
      style={{ left, width, top: VIDEO_TOP, height: VIDEO_H }}
      data-status={status}
      data-clip-id={clip.id}
      data-selected={selected || undefined}
      title={asset.originalPath}
      onPointerDown={(e) => onBodyPointerDown?.(e, clip)}
    >
      {width >= 12 && handle("start")}
      {width >= 12 && handle("end")}
      {tip && (
        <div
          className={`pointer-events-none absolute -top-6 z-30 whitespace-nowrap rounded bg-black px-1.5 py-0.5 font-mono text-[10px] text-white ${
            tip.edge === "start" ? "left-0" : "right-0"
          }`}
        >
          {tip.text}
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[3px]">
      {width > 40 && (
        <div className="absolute left-0 top-0 flex max-w-full items-center gap-1.5 rounded-br bg-black/65 px-1.5 py-0.5 text-[10px] leading-tight">
          <span className="truncate font-medium">{asset.name}</span>
          <span className="shrink-0 font-mono text-muted">{formatTimecode(clipDuration(clip), fps)}</span>
          {(clip.muted || clip.volume !== 1) && (
            <span className="shrink-0 rounded bg-white/15 px-1 text-[9px]" data-testid="clip-volume-badge">
              {clip.muted ? "🔇 Muted" : `🔊 ${Math.round(clip.volume * 100)}%`}
            </span>
          )}
        </div>
      )}

      {status === "converting" && (
        <div className="pointer-events-auto absolute inset-x-0 bottom-0 flex items-center gap-2 bg-black/70 px-1.5 py-1 text-[10px]">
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
        <div className="pointer-events-auto absolute inset-x-0 bottom-0 flex items-center gap-2 bg-red-950/90 px-1.5 py-1 text-[10px]">
          <span className="truncate text-red-300" title={runtime?.error}>
            {runtime?.error ?? "Error"}
          </span>
          {runtime?.error === MISSING_MEDIA ? (
            <button type="button" className="ml-auto shrink-0 font-medium text-white hover:underline" onClick={() => void relinkAsset(asset.id)}>
              Relink…
            </button>
          ) : (
            <button
              type="button"
              className="ml-auto shrink-0 text-muted hover:text-fg"
              onClick={() => retryPrepare(asset.id, asset.originalPath)}
            >
              Retry
            </button>
          )}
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
    </div>
  );
}
