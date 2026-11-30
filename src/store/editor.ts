"use client";
/**
 * Editor state. The project lives in an undo history; runtime media state
 * (import status, progress, cache paths) and toasts live outside it so undo
 * never rolls back things like conversion progress.
 */
import { create } from "zustand";
import { canRedo, canUndo, commit, createHistory, endCoalescing, redo, undo, type History } from "@/core/history";
import { createId } from "@/core/id";
import { createOverlay } from "@/core/overlays";
import { createProject } from "@/core/project";
import { clampToTimeline } from "@/core/playback";
import { removeClip, split, timelineDuration } from "@/core/timeline";
import { DEFAULT_PX_PER_SEC, clampZoom } from "@/core/timeline-view";
import type { MediaRuntime, Project } from "@/core/types";

export type Selection = { kind: "clip"; id: string } | { kind: "overlay"; id: string } | null;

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
  selection: Selection;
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
  select: (selection: Selection) => void;
  /** Split the clip under the playhead. Returns false when there is nothing to split. */
  splitAtPlayhead: () => boolean;
  /** Add a text overlay at the playhead and select it. */
  addTextAtPlayhead: () => string | null;
  /** Where the project is saved (null = never saved). */
  projectPath: string | null;
  /** The project as last saved/opened; the project is dirty when `history.present` differs. */
  savedProject: Project | null;
  /** Replace everything with a loaded/new project (clears history, media state, selection). */
  loadProject: (project: Project, path: string | null, clean: boolean) => void;
  /** Record a successful save; `project` replaces the present state without an undo step. */
  markSaved: (path: string, project: Project) => void;
  /** Preview-only Instagram safe-area guide. */
  showSafeArea: boolean;
  setShowSafeArea: (show: boolean) => void;
  /** Delete the selected clip or overlay. */
  deleteSelection: () => boolean;
}

/** Keep the playhead and selection valid after undo/redo. */
function afterHistoryChange(s: EditorState, history: History<Project>): Partial<EditorState> {
  if (history === s.history) return {};
  const p = history.present;
  const total = timelineDuration(p.clips);
  const sel = s.selection;
  const selectionValid =
    !sel ||
    (sel.kind === "clip" ? p.clips.some((c) => c.id === sel.id) : p.overlays.some((o) => o.id === sel.id));
  return {
    history,
    selection: selectionValid ? sel : null,
    ...(s.playheadSec > total ? { playheadSec: total, seekVersion: s.seekVersion + 1 } : {}),
  };
}

const initialProject = createProject();

export const useEditor = create<EditorState>()((set, get) => ({
  history: createHistory(initialProject),
  media: {},
  toasts: [],
  pxPerSec: DEFAULT_PX_PER_SEC,
  playheadSec: 0,
  playing: false,
  seekVersion: 0,
  selection: null,
  showSafeArea: false,
  projectPath: null,
  savedProject: initialProject,

  edit: (update, coalesceKey) => set((s) => ({ history: commit(s.history, update(s.history.present), coalesceKey) })),
  endEdit: () => set((s) => ({ history: endCoalescing(s.history) })),
  undo: () => set((s) => afterHistoryChange(s, undo(s.history))),
  redo: () => set((s) => afterHistoryChange(s, redo(s.history))),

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
  select: (selection) => set({ selection }),
  setShowSafeArea: (showSafeArea) => set({ showSafeArea }),

  loadProject: (project, path, clean) =>
    set((s) => ({
      history: createHistory(project),
      media: {},
      selection: null,
      playheadSec: 0,
      seekVersion: s.seekVersion + 1,
      playing: false,
      projectPath: path,
      savedProject: clean ? project : null,
    })),
  markSaved: (path, project) =>
    set((s) => ({ history: { ...s.history, present: project }, projectPath: path, savedProject: project })),

  addTextAtPlayhead: () => {
    const s = get();
    const p = s.history.present;
    const total = timelineDuration(p.clips);
    if (total <= 0) return null;
    const overlay = createOverlay(createId(), Math.min(s.playheadSec, Math.max(0, total - 0.1)), total);
    set({ history: commit(s.history, { ...p, overlays: [...p.overlays, overlay] }), selection: { kind: "overlay", id: overlay.id } });
    return overlay.id;
  },

  splitAtPlayhead: () => {
    const s = get();
    const before = s.history.present;
    const clips = split(before.clips, s.playheadSec, createId());
    if (clips.length === before.clips.length) return false;
    set({ history: commit(s.history, { ...before, clips }) });
    return true;
  },

  deleteSelection: () => {
    const s = get();
    const sel = s.selection;
    if (!sel) return false;
    const before = s.history.present;
    const next =
      sel.kind === "clip"
        ? { ...before, clips: removeClip(before.clips, sel.id) }
        : { ...before, overlays: before.overlays.filter((o) => o.id !== sel.id) };
    if (next.clips.length === before.clips.length && next.overlays.length === before.overlays.length) return false;
    const total = timelineDuration(next.clips);
    set({
      history: commit(s.history, next),
      selection: null,
  showSafeArea: false,
  projectPath: null,
  savedProject: initialProject,
      playheadSec: Math.min(s.playheadSec, total),
      seekVersion: s.seekVersion + 1,
    });
    return true;
  },
}));

export const useProject = () => useEditor((s) => s.history.present);
export const useIsDirty = () => useEditor((s) => s.history.present !== s.savedProject);
export const useCanUndo = () => useEditor((s) => canUndo(s.history));
export const useCanRedo = () => useEditor((s) => canRedo(s.history));
