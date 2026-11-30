"use client";
/**
 * Editor state. The project lives in an undo history; runtime media state
 * (import status, progress, cache paths) and toasts live outside it so undo
 * never rolls back things like conversion progress.
 */
import { create } from "zustand";
import { canRedo, canUndo, commit, createHistory, endCoalescing, redo, undo, type History } from "@/core/history";
import { createId } from "@/core/id";
import { createProject } from "@/core/project";
import { clampToTimeline } from "@/core/playback";
import { timelineDuration } from "@/core/timeline";
import { DEFAULT_PX_PER_SEC, clampZoom } from "@/core/timeline-view";
import type { MediaRuntime, Project } from "@/core/types";

export interface Toast {
  id: string;
  kind: "error" | "info";
  message: string;
}

interface EditorState {
  history: History<Project>;
  media: Record<string, MediaRuntime>;
  toasts: Toast[];
  /** Timeline zoom in CSS px per second. View state: not undoable. */
  pxPerSec: number;
  /** Current time on the timeline, in seconds. */
  playheadSec: number;
  playing: boolean;
  /** Incremented on every user seek so the preview engine can react (playback updates don't bump it). */
  seekVersion: number;

  /** Apply an undoable edit. Edits with the same coalesceKey merge into one undo step. */
  edit: (update: (project: Project) => Project, coalesceKey?: string) => void;
  /** Close the current coalesced edit (e.g. on pointer up). */
  endEdit: () => void;
  undo: () => void;
  redo: () => void;

  setMedia: (assetId: string, patch: Partial<MediaRuntime>) => void;
  pushToast: (kind: Toast["kind"], message: string) => void;
  dismissToast: (id: string) => void;
  setZoom: (pxPerSec: number) => void;
  /** Playhead update from playback (does not trigger a seek). */
  setPlayhead: (sec: number) => void;
  /** User seek (ruler, keys, timecode): moves the playhead and tells the preview to jump. */
  seek: (sec: number) => void;
  setPlaying: (playing: boolean) => void;
}

export const useEditor = create<EditorState>()((set) => ({
  history: createHistory(createProject()),
  media: {},
  toasts: [],
  pxPerSec: DEFAULT_PX_PER_SEC,
  playheadSec: 0,
  playing: false,
  seekVersion: 0,

  edit: (update, coalesceKey) => set((s) => ({ history: commit(s.history, update(s.history.present), coalesceKey) })),
  endEdit: () => set((s) => ({ history: endCoalescing(s.history) })),
  undo: () => set((s) => ({ history: undo(s.history) })),
  redo: () => set((s) => ({ history: redo(s.history) })),

  setMedia: (assetId, patch) =>
    set((s) => ({
      media: { ...s.media, [assetId]: { ...(s.media[assetId] ?? { status: "probing" }), ...patch } },
    })),
  pushToast: (kind, message) => set((s) => ({ toasts: [...s.toasts, { id: createId(), kind, message }].slice(-5) })),
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setZoom: (pxPerSec) => set({ pxPerSec: clampZoom(pxPerSec) }),
  setPlayhead: (sec) => set({ playheadSec: Math.max(0, sec) }),
  seek: (sec) =>
    set((s) => ({
      playheadSec: clampToTimeline(sec, timelineDuration(s.history.present.clips)),
      seekVersion: s.seekVersion + 1,
    })),
  setPlaying: (playing) => set({ playing }),
}));

export const useProject = () => useEditor((s) => s.history.present);
export const useCanUndo = () => useEditor((s) => canUndo(s.history));
export const useCanRedo = () => useEditor((s) => canRedo(s.history));
