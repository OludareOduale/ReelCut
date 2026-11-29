"use client";
/**
 * Loads thumbnail sprites and waveform peaks once per file and keeps them in memory.
 * `subscribe` lets the timeline redraw when something finishes loading.
 */
import { mediaUrl } from "@/core/media-url";

const sprites = new Map<string, HTMLImageElement>();
const peaks = new Map<string, Float32Array>();
const pending = new Set<string>();
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Loaded sprite for a path, or null (and starts loading it). */
export function getSprite(path: string): HTMLImageElement | null {
  const img = sprites.get(path);
  if (img) return img.complete && img.naturalWidth > 0 ? img : null;
  const el = new Image();
  el.crossOrigin = "anonymous";
  el.decoding = "async";
  el.onload = notify;
  el.src = mediaUrl(path);
  sprites.set(path, el);
  return null;
}

/** Loaded peaks for a path, or null (and starts loading them). */
export function getPeaks(path: string): Float32Array | null {
  const data = peaks.get(path);
  if (data) return data;
  if (!pending.has(path)) {
    pending.add(path);
    fetch(mediaUrl(path))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((buf) => {
        peaks.set(path, new Float32Array(buf));
        notify();
      })
      .catch((err) => console.warn(`Could not load waveform ${path}:`, err))
      .finally(() => pending.delete(path));
  }
  return null;
}
