"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { insertionMarkerSec, reorderTarget } from "@/core/edit-gestures";
import { clipDuration, clipStartTimes, reorder, timelineDuration } from "@/core/timeline";
import { MAX_PX_PER_SEC, MIN_PX_PER_SEC, fitZoom, zoomAround } from "@/core/timeline-view";
import { useEditor, useProject } from "@/store/editor";
import { subscribe } from "./assets-cache";
import { ClipBox } from "./ClipBox";
import { OverlayBar } from "./OverlayBar";
import { Playhead } from "./Playhead";
import { drawTimeline } from "./draw";
import { END_PADDING_PX, RULER_H, TEXT_H, TEXT_TOP, TIMELINE_H, VIDEO_H, VIDEO_TOP } from "./layout";

export function Timeline() {
  const project = useProject();
  const media = useEditor((s) => s.media);
  const pxPerSec = useEditor((s) => s.pxPerSec);
  const { setZoom, seek } = useEditor.getState();

  const scrollerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewportW, setViewportW] = useState(0);
  /** Scroll position to apply after a zoom re-render. */
  const pendingScroll = useRef<number | null>(null);

  const { clips } = project;
  const starts = useMemo(() => clipStartTimes(clips), [clips]);
  const total = timelineDuration(clips);
  const assets = useMemo(() => new Map(project.assets.map((a) => [a.id, a])), [project.assets]);
  const contentW = Math.max(viewportW, Math.ceil(total * pxPerSec) + END_PADDING_PX);

  // Latest draw inputs, read by the scroll/resize/asset-load handlers without re-subscribing.
  const drawInput = useRef({ pxPerSec, clips, starts, assets, media });

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const scroller = scrollerRef.current;
    if (!canvas || !scroller) return;
    const width = scroller.clientWidth;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(TIMELINE_H * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(TIMELINE_H * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${TIMELINE_H}px`;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawTimeline(ctx, { width, height: TIMELINE_H, scrollLeft: scroller.scrollLeft, ...drawInput.current });
  }, []);

  // Redraw at most once per frame.
  const frame = useRef(0);
  const scheduleRedraw = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(redraw);
  }, [redraw]);

  useLayoutEffect(() => {
    drawInput.current = { pxPerSec, clips, starts, assets, media };
    if (pendingScroll.current !== null && scrollerRef.current) {
      scrollerRef.current.scrollLeft = pendingScroll.current;
      pendingScroll.current = null;
    }
    redraw();
  });

  useEffect(() => subscribe(scheduleRedraw), [scheduleRedraw]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const ro = new ResizeObserver(() => {
      setViewportW(scroller.clientWidth);
      scheduleRedraw();
    });
    ro.observe(scroller);
    scroller.addEventListener("scroll", scheduleRedraw, { passive: true });
    return () => {
      ro.disconnect();
      scroller.removeEventListener("scroll", scheduleRedraw);
    };
  }, [scheduleRedraw]);

  const zoomBy = useCallback(
    (factor: number, anchorPx?: number) => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const state = useEditor.getState();
      // Default anchor: the playhead if visible, else the viewport centre.
      const playheadPx = state.playheadSec * state.pxPerSec - scroller.scrollLeft;
      const anchor =
        anchorPx ?? (playheadPx >= 0 && playheadPx <= scroller.clientWidth ? playheadPx : scroller.clientWidth / 2);
      const next = zoomAround(state.pxPerSec, factor, anchor, scroller.scrollLeft);
      pendingScroll.current = next.scrollLeft;
      setZoom(next.pxPerSec);
    },
    [setZoom],
  );

  const fit = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    pendingScroll.current = 0;
    setZoom(fitZoom(timelineDuration(useEditor.getState().history.present.clips), scroller.clientWidth - 40));
  }, [setZoom]);

  // Re-fit whenever media is imported (asset count grows).
  const assetCount = project.assets.length;
  const lastAssetCount = useRef(0);
  useEffect(() => {
    if (assetCount > lastAssetCount.current && total > 0) fit();
    lastAssetCount.current = assetCount;
  }, [assetCount, total, fit]);

  // Wheel: Ctrl/Cmd zooms around the cursor; otherwise scroll horizontally.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        zoomBy(Math.exp(-e.deltaY * 0.002), e.clientX - scroller.getBoundingClientRect().left);
      } else {
        scroller.scrollLeft += e.deltaX + e.deltaY;
      }
    };
    scroller.addEventListener("wheel", onWheel, { passive: false });
    return () => scroller.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  // +/- keys zoom (ignored while typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") zoomBy(1.25);
      else if (e.key === "-" || e.key === "_") zoomBy(0.8);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomBy]);

  // Click or drag on the ruler to move the playhead.
  const scrubTo = (clientX: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const x = clientX - scroller.getBoundingClientRect().left + scroller.scrollLeft;
    seek(x / pxPerSec);
  };

  // Drag-to-reorder: press on a clip body, move > 4 px, drop on the insertion marker.
  const [reorderDrag, setReorderDrag] = useState<{ fromIndex: number; toIndex: number; ghostX: number; width: number } | null>(null);
  const onClipPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, clip: { id: string }) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const state = useEditor.getState();
    state.select({ kind: "clip", id: clip.id });
    const scroller = scrollerRef.current;
    const clipsNow = state.history.present.clips;
    const fromIndex = clipsNow.findIndex((c) => c.id === clip.id);
    if (!scroller || fromIndex < 0) return;
    const startX = e.clientX;
    const pps = state.pxPerSec;
    const clipStartPx = clipStartTimes(clipsNow)[fromIndex] * pps;
    const width = clipDuration(clipsNow[fromIndex]) * pps;
    const grabOffset = e.clientX - scroller.getBoundingClientRect().left + scroller.scrollLeft - clipStartPx;
    let dragging = false;
    let toIndex = fromIndex;

    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.abs(ev.clientX - startX) < 4) return;
      dragging = true;
      const x = ev.clientX - scroller.getBoundingClientRect().left + scroller.scrollLeft;
      toIndex = reorderTarget(clipsNow, fromIndex, x / pps);
      setReorderDrag({ fromIndex, toIndex, ghostX: x - grabOffset, width });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setReorderDrag(null);
      if (dragging && toIndex !== fromIndex) {
        useEditor.getState().edit((p) => ({ ...p, clips: reorder(p.clips, fromIndex, toIndex) }));
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  // Log-scale slider position 0..1000 <-> px/sec.
  const sliderValue = Math.round((Math.log(pxPerSec / MIN_PX_PER_SEC) / Math.log(MAX_PX_PER_SEC / MIN_PX_PER_SEC)) * 1000);
  const fromSlider = (v: number) => MIN_PX_PER_SEC * Math.pow(MAX_PX_PER_SEC / MIN_PX_PER_SEC, v / 1000);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-7 shrink-0 items-center gap-3 px-1">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Timeline</h2>
        <div className="ml-auto flex items-center gap-2 text-xs text-muted">
          <button type="button" className="rounded px-1.5 hover:bg-panel hover:text-fg" onClick={() => zoomBy(0.8)} aria-label="Zoom out">
            −
          </button>
          <input
            type="range"
            min={0}
            max={1000}
            value={sliderValue}
            onChange={(e) => {
              const scroller = scrollerRef.current;
              if (!scroller) return;
              zoomBy(fromSlider(Number(e.target.value)) / pxPerSec);
            }}
            className="w-32 accent-accent"
            aria-label="Timeline zoom"
          />
          <button type="button" className="rounded px-1.5 hover:bg-panel hover:text-fg" onClick={() => zoomBy(1.25)} aria-label="Zoom in">
            +
          </button>
          <button type="button" className="rounded border border-border px-2 py-0.5 hover:bg-panel hover:text-fg" onClick={fit}>
            Fit
          </button>
        </div>
      </div>

      <div ref={scrollerRef} className="relative min-h-0 flex-1 overflow-x-auto overflow-y-hidden" data-testid="timeline-scroller">
        <div
          className="relative"
          style={{ width: contentW, height: TIMELINE_H }}
          onPointerDown={(e) => {
            // Clicking empty timeline space clears the selection.
            if (e.target === e.currentTarget) useEditor.getState().select(null);
          }}
        >
          {/* Viewport-sized canvas that stays put while the content scrolls. */}
          <canvas ref={canvasRef} className="pointer-events-none sticky left-0 top-0 block" />

          {/* Ruler hit area */}
          <div
            className="absolute inset-x-0 top-0 cursor-ew-resize"
            style={{ height: RULER_H }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubTo(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) scrubTo(e.clientX);
            }}
          />

          {clips.map((clip, i) => {
            const asset = assets.get(clip.assetId);
            if (!asset) return null;
            return (
              <ClipBox
                key={clip.id}
                clip={clip}
                asset={asset}
                runtime={media[asset.id]}
                left={starts[i] * pxPerSec}
                width={clipDuration(clip) * pxPerSec}
                fps={project.fps}
                onBodyPointerDown={onClipPointerDown}
              />
            );
          })}

          {/* Text track */}
          <div
            className="pointer-events-none absolute inset-x-0 border-y border-dashed border-border/60"
            style={{ top: TEXT_TOP, height: TEXT_H }}
            aria-label="Text track"
          />
          {project.overlays.map((o) => (
            <OverlayBar key={o.id} overlay={o} pxPerSec={pxPerSec} totalSec={total} />
          ))}

          {clips.length === 0 && (
            <div className="absolute inset-x-4 flex items-center justify-center rounded border border-dashed border-border text-sm text-muted" style={{ top: RULER_H + 6, height: 76 }}>
              Drop videos here or click Import…
            </div>
          )}

          {reorderDrag && (
            <>
              {/* Dim the clip being moved, show where it will land and a ghost under the pointer. */}
              <div
                className="pointer-events-none absolute z-20 bg-black/50"
                style={{ left: starts[reorderDrag.fromIndex] * pxPerSec, width: reorderDrag.width, top: VIDEO_TOP, height: VIDEO_H }}
              />
              <div
                className="pointer-events-none absolute z-30 w-1 -translate-x-1/2 rounded bg-white"
                style={{ left: insertionMarkerSec(clips, reorderDrag.fromIndex, reorderDrag.toIndex) * pxPerSec, top: VIDEO_TOP - 4, height: VIDEO_H + 8 }}
                data-testid="insertion-marker"
              />
              <div
                className="pointer-events-none absolute z-30 rounded-[3px] border-2 border-white bg-accent/40 shadow-xl"
                style={{ left: reorderDrag.ghostX, width: reorderDrag.width, top: VIDEO_TOP + 6, height: VIDEO_H - 12 }}
              />
            </>
          )}

          <Playhead scrollerRef={scrollerRef} />
        </div>
      </div>
    </div>
  );
}
