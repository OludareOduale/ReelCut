"use client";

import { useEffect, useRef, useState } from "react";
import { stepFrames } from "@/core/playback";
import { activeOverlays, updateOverlay } from "@/core/overlays";
import { clampReframe, defaultReframe, outputSize, panByPixels } from "@/core/reframe";
import { formatTimecode } from "@/core/time";
import { locate, timelineDuration, updateClip } from "@/core/timeline";
import { ensureFontsLoaded } from "@/render/fonts";
import { PreviewEngine } from "@/render/preview-engine";
import { overlayHitRect } from "@/render/text";
import { useEditor, useProject } from "@/store/editor";

let currentEngine: PreviewEngine | null = null;

/** The mounted preview engine (for keyboard shortcuts and tests). */
export function getPreviewEngine(): PreviewEngine | null {
  return currentEngine;
}

declare global {
  interface Window {
    __reelcutPreview?: PreviewEngine | null;
  }
}

export function Preview() {
  const project = useProject();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const out = outputSize(project.aspect);

  // Fit the output aspect into the available space.
  const scale = box.w > 0 && box.h > 0 ? Math.min(box.w / out.w, box.h / out.h) : 0;
  const displayW = Math.floor(out.w * scale);
  const displayH = Math.floor(out.h * scale);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBox({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Create the engine once and wire it to the store.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const store = useEditor;
    const engine = new PreviewEngine(canvas, {
      getState: () => {
        const s = store.getState();
        return { project: s.history.present, media: s.media, playheadSec: s.playheadSec };
      },
      onTime: (t) => store.getState().setPlayhead(t),
      onPlayingChange: (playing) => store.getState().setPlaying(playing),
    });
    currentEngine = engine;
    window.__reelcutPreview = engine;

    void ensureFontsLoaded().then(() => engine.refresh());
    const unsubscribe = store.subscribe((s, prev) => {
      if (s.seekVersion !== prev.seekVersion) engine.seek(s.playheadSec);
      else if (s.history.present !== prev.history.present || s.media !== prev.media) engine.refresh();
    });
    engine.refresh();
    return () => {
      unsubscribe();
      engine.destroy();
      currentEngine = null;
      window.__reelcutPreview = null;
    };
  }, []);

  // Size the canvas backing store to the displayed size (capped at the output size).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || displayW === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.min(out.w, Math.round(displayW * dpr));
    canvas.height = Math.min(out.h, Math.round(displayH * dpr));
    currentEngine?.refresh();
  }, [displayW, displayH, out.w, out.h]);

  // Reframe the clip under the playhead: drag pans, wheel zooms, double-click resets to fill.
  const clipUnderPlayhead = () => {
    const s = useEditor.getState();
    const p = s.history.present;
    const loc = locate(p.clips, Math.min(s.playheadSec, timelineDuration(p.clips) - 1e-6));
    const asset = loc && p.assets.find((a) => a.id === loc.clip.assetId);
    return loc && asset ? { clip: loc.clip, src: { w: asset.width, h: asset.height } } : null;
  };
  const toOutputPx = (cssPx: number) => (displayW > 0 ? (cssPx * out.w) / displayW : 0);
  const pan = useRef<{ x: number; y: number; id: string; key: string } | null>(null);
  const textDrag = useRef<{ id: string; x0: number; y0: number; ox: number; oy: number; key: string } | null>(null);
  const [guides, setGuides] = useState<{ v: boolean; h: boolean } | null>(null);
  const selectedOverlay = useEditor((s) =>
    s.selection?.kind === "overlay" ? s.history.present.overlays.find((o) => o.id === s.selection!.id) ?? null : null,
  );
  const playheadSec = useEditor((s) => s.playheadSec);
  const showSafeArea = useEditor((s) => s.showSafeArea);
  const toOutput = (e: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) * out.w) / rect.width, y: ((e.clientY - rect.top) * out.h) / rect.height };
  };
  /** Topmost overlay visible at the playhead under the pointer. */
  const overlayAt = (pt: { x: number; y: number }) => {
    const s = useEditor.getState();
    const p = s.history.present;
    const visible = activeOverlays(p.overlays, s.playheadSec);
    for (let i = visible.length - 1; i >= 0; i--) {
      const r = overlayHitRect(visible[i], out);
      if (pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h) return visible[i];
    }
    return null;
  };
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      const target = clipUnderPlayhead();
      if (!target) return;
      e.preventDefault();
      const s = useEditor.getState();
      const o = outputSize(s.history.present.aspect);
      s.select({ kind: "clip", id: target.clip.id });
      s.edit(
        (p) => ({
          ...p,
          clips: updateClip(p.clips, target.clip.id, {
            reframe: clampReframe(target.src, o, { ...target.clip.reframe, zoom: target.clip.reframe.zoom * Math.exp(-e.deltaY * 0.0015) }),
          }),
        }),
        `wheel-zoom:${target.clip.id}`,
      );
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      wheelTimer.current = setTimeout(() => useEditor.getState().endEdit(), 400);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <div className="flex h-full min-h-0 w-full flex-col items-center gap-2">
      <div ref={containerRef} className="flex min-h-0 w-full flex-1 items-center justify-center">
        <div className="relative" style={{ width: displayW, height: displayH }}>
        <canvas
          ref={canvasRef}
          className={`rounded-sm bg-black shadow-lg ring-1 ring-border ${project.clips.length ? "cursor-grab active:cursor-grabbing" : ""}`}
          style={{ width: displayW, height: displayH, touchAction: "none" }}
          data-testid="preview-canvas"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const hit = overlayAt(toOutput(e));
            if (hit) {
              e.currentTarget.setPointerCapture(e.pointerId);
              useEditor.getState().select({ kind: "overlay", id: hit.id });
              textDrag.current = { id: hit.id, x0: e.clientX, y0: e.clientY, ox: hit.x, oy: hit.y, key: `text-drag:${hit.id}:${Date.now()}` };
              return;
            }
            const target = clipUnderPlayhead();
            if (!target || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            useEditor.getState().select({ kind: "clip", id: target.clip.id });
            pan.current = { x: e.clientX, y: e.clientY, id: target.clip.id, key: `pan:${target.clip.id}:${e.pointerId}:${Date.now()}` };
          }}
          onPointerMove={(e) => {
            const td = textDrag.current;
            if (td) {
              const rect = e.currentTarget.getBoundingClientRect();
              let x = td.ox + (e.clientX - td.x0) / rect.width;
              let y = td.oy + (e.clientY - td.y0) / rect.height;
              // Snap to the centre lines (Alt disables).
              const snapV = !e.altKey && Math.abs(x - 0.5) < 0.015;
              const snapH = !e.altKey && Math.abs(y - 0.5) < 0.015;
              if (snapV) x = 0.5;
              if (snapH) y = 0.5;
              setGuides({ v: snapV, h: snapH });
              useEditor.getState().edit((p) => ({ ...p, overlays: updateOverlay(p.overlays, td.id, { x, y }) }), td.key);
              return;
            }
            const drag = pan.current;
            if (!drag) return;
            const dx = toOutputPx(e.clientX - drag.x);
            const dy = toOutputPx(e.clientY - drag.y);
            drag.x = e.clientX;
            drag.y = e.clientY;
            const s = useEditor.getState();
            const p = s.history.present;
            const clip = p.clips.find((c) => c.id === drag.id);
            const asset = clip && p.assets.find((a) => a.id === clip.assetId);
            if (!clip || !asset) return;
            const reframe = panByPixels({ w: asset.width, h: asset.height }, out, clip.reframe, dx, dy);
            s.edit((pp) => ({ ...pp, clips: updateClip(pp.clips, drag.id, { reframe }) }), drag.key);
          }}
          onPointerUp={() => {
            if (pan.current || textDrag.current) useEditor.getState().endEdit();
            pan.current = null;
            textDrag.current = null;
            setGuides(null);
          }}
          onPointerCancel={() => {
            pan.current = null;
            textDrag.current = null;
            setGuides(null);
            useEditor.getState().endEdit();
          }}
          onDoubleClick={(e) => {
            if (overlayAt(toOutput(e))) return;
            const target = clipUnderPlayhead();
            if (!target) return;
            const o = outputSize(useEditor.getState().history.present.aspect);
            useEditor.getState().edit((p) => ({ ...p, clips: updateClip(p.clips, target.clip.id, { reframe: defaultReframe(target.src, o) }) }));
          }}
        />
        {/* Preview-only guides (never exported). */}
        <PreviewGuides
          out={out}
          scale={displayW / out.w}
          selected={selectedOverlay && activeOverlays([selectedOverlay], playheadSec).length ? selectedOverlay : null}
          guides={guides}
          safeArea={showSafeArea && project.aspect === "9:16"}
        />
        </div>
      </div>
      <Transport />
    </div>
  );
}

/** Approximate Instagram Reels safe zone for 9:16 (fraction of the frame kept clear of UI). */
const SAFE = { top: 0.12, bottom: 0.22, left: 0.06, right: 0.17 };

function PreviewGuides({
  out,
  scale,
  selected,
  guides,
  safeArea,
}: {
  out: { w: number; h: number };
  scale: number;
  selected: import("@/core/types").TextOverlay | null;
  guides: { v: boolean; h: boolean } | null;
  safeArea: boolean;
}) {
  const r = selected ? overlayHitRect(selected, out) : null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {safeArea && (
        <div
          className="absolute border border-dashed border-sky-400/80"
          style={{ left: `${SAFE.left * 100}%`, right: `${SAFE.right * 100}%`, top: `${SAFE.top * 100}%`, bottom: `${SAFE.bottom * 100}%` }}
          data-testid="safe-area"
        >
          <span className="absolute left-1 top-1 rounded bg-sky-900/70 px-1 text-[9px] text-sky-200">Safe zone</span>
        </div>
      )}
      {r && (
        <div
          className="absolute border border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
          style={{ left: r.x * scale - 3, top: r.y * scale - 3, width: r.w * scale + 6, height: r.h * scale + 6 }}
          data-testid="overlay-selection"
        />
      )}
      {guides?.v && <div className="absolute inset-y-0 left-1/2 w-px bg-fuchsia-400" />}
      {guides?.h && <div className="absolute inset-x-0 top-1/2 h-px bg-fuchsia-400" />}
    </div>
  );
}

function Transport() {
  const project = useProject();
  const playheadSec = useEditor((s) => s.playheadSec);
  const playing = useEditor((s) => s.playing);
  const seek = useEditor((s) => s.seek);
  const total = timelineDuration(project.clips);
  const disabled = total <= 0;

  const btn = "rounded px-2 py-1 text-sm text-muted hover:bg-panel-2 hover:text-fg disabled:opacity-30";
  return (
    <div className="flex items-center gap-1" onMouseUp={(e) => (e.target as HTMLElement).closest("button")?.blur()}>
      <button type="button" className={btn} disabled={disabled} onClick={() => seek(0)} aria-label="Go to start" title="Go to start (Home)">
        ⏮
      </button>
      <button
        type="button"
        className={btn}
        disabled={disabled}
        onClick={() => seek(stepFrames(playheadSec, -1, project.fps, total))}
        aria-label="Previous frame"
        title="Previous frame (←)"
      >
        ◀︎
      </button>
      <button
        type="button"
        className="mx-1 flex h-8 w-8 items-center justify-center rounded-full bg-fg text-bg hover:bg-white disabled:opacity-30"
        disabled={disabled}
        onClick={() => getPreviewEngine()?.toggle()}
        aria-label={playing ? "Pause" : "Play"}
        title="Play/pause (Space)"
        data-testid="play-toggle"
      >
        {playing ? "❚❚" : "▶"}
      </button>
      <button
        type="button"
        className={btn}
        disabled={disabled}
        onClick={() => seek(stepFrames(playheadSec, 1, project.fps, total))}
        aria-label="Next frame"
        title="Next frame (→)"
      >
        ▶︎
      </button>
      <button type="button" className={btn} disabled={disabled} onClick={() => seek(total)} aria-label="Go to end" title="Go to end (End)">
        ⏭
      </button>
      <SafeAreaToggle />
      <span className="ml-3 font-mono text-xs tabular-nums text-muted" data-testid="timecode">
        {formatTimecode(playheadSec, project.fps)} / {formatTimecode(total, project.fps)}
      </span>
    </div>
  );
}

function SafeAreaToggle() {
  const show = useEditor((s) => s.showSafeArea);
  const aspect = useEditor((s) => s.history.present.aspect);
  if (aspect !== "9:16") return null;
  return (
    <button
      type="button"
      onClick={() => useEditor.getState().setShowSafeArea(!show)}
      onMouseUp={(e) => e.currentTarget.blur()}
      className={`ml-3 rounded border px-2 py-0.5 text-[11px] ${show ? "border-sky-400 text-sky-300" : "border-border text-muted hover:text-fg"}`}
      title="Show the area Instagram's buttons and captions usually leave clear"
    >
      Safe zone
    </button>
  );
}
