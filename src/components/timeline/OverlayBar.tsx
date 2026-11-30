"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { SNAP_PX, snapTime } from "@/core/edit-gestures";
import { moveOverlay, setOverlayTiming, visibleOverlayRange } from "@/core/overlays";
import { clipStartTimes, timelineDuration } from "@/core/timeline";
import type { TextOverlay } from "@/core/types";
import { useEditor } from "@/store/editor";
import { TEXT_H, TEXT_TOP } from "./layout";

type Mode = "move" | "start" | "end";

/** One text overlay on the text track: drag to move, drag edges to change in/out. */
export function OverlayBar({ overlay, pxPerSec, totalSec }: { overlay: TextOverlay; pxPerSec: number; totalSec: number }) {
  const selected = useEditor((s) => s.selection?.kind === "overlay" && s.selection.id === overlay.id);
  const drag = useRef<{ mode: Mode; startX: number; o: TextOverlay; key: string } | null>(null);
  const range = visibleOverlayRange(overlay, totalSec);
  const outOfRange = range === null;
  const startSec = overlay.startSec;
  const endSec = range ? range.endSec : overlay.endSec;

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Which part was grabbed: an edge handle (data-overlay-trim) or the body.
    const mode = ((e.target as HTMLElement).dataset.overlayTrim as Mode | undefined) ?? "move";
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    useEditor.getState().select({ kind: "overlay", id: overlay.id });
    drag.current = { mode, startX: e.clientX, o: overlay, key: `overlay-${mode}:${overlay.id}:${e.pointerId}:${Date.now()}` };
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const s = useEditor.getState();
    const p = s.history.present;
    const total = timelineDuration(p.clips);
    const delta = (e.clientX - d.startX) / s.pxPerSec;
    const starts = clipStartTimes(p.clips);
    const targets = e.altKey ? [] : [0, total, s.playheadSec, ...starts];
    const thr = SNAP_PX / s.pxPerSec;
    let next: TextOverlay;
    if (d.mode === "move") {
      const len = d.o.endSec - d.o.startSec;
      // Snap whichever edge is closer to a target.
      const a = snapTime(d.o.startSec + delta, targets, thr);
      const b = snapTime(d.o.endSec + delta, targets, thr);
      const start = a.snapped !== null ? a.t : b.snapped !== null ? b.t - len : d.o.startSec + delta;
      next = moveOverlay(d.o, start, total);
    } else if (d.mode === "start") {
      next = setOverlayTiming(d.o, snapTime(d.o.startSec + delta, targets, thr).t, d.o.endSec, total);
    } else {
      next = setOverlayTiming(d.o, d.o.startSec, snapTime(d.o.endSec + delta, targets, thr).t, total);
    }
    s.edit((pp) => ({ ...pp, overlays: pp.overlays.map((o) => (o.id === overlay.id ? { ...o, startSec: next.startSec, endSec: next.endSec } : o)) }), d.key);
  };
  const up = () => {
    if (drag.current) useEditor.getState().endEdit();
    drag.current = null;
  };

  const handlers = { onPointerMove: move, onPointerUp: up, onPointerCancel: up };
  return (
    <div
      className={`absolute flex items-center overflow-hidden rounded-[3px] border text-[10px] ${
        outOfRange ? "border-dashed border-amber-500/70 bg-amber-900/30" : selected ? "border-white bg-amber-500/50" : "border-amber-400/70 bg-amber-500/25"
      }`}
      style={{ left: startSec * pxPerSec, width: Math.max(6, (endSec - startSec) * pxPerSec), top: TEXT_TOP + 2, height: TEXT_H - 4 }}
      data-overlay-id={overlay.id}
      title={outOfRange ? "This text starts after the end of the video" : overlay.text}
      onPointerDown={down}
      {...handlers}
    >
      <div className="absolute left-0 top-0 z-10 h-full w-1.5 cursor-ew-resize hover:bg-white/50" data-overlay-trim="start" />
      <span className="pointer-events-none truncate px-2 font-medium">T&nbsp;&nbsp;{overlay.text.split("\n")[0] || "(empty)"}</span>
      <div className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-ew-resize hover:bg-white/50" data-overlay-trim="end" />
    </div>
  );
}
