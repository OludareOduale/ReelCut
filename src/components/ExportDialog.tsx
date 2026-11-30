"use client";

import { useEffect, useRef, useState } from "react";
import { safeFileName } from "@/core/recents";
import { formatTimecode } from "@/core/time";
import { timelineDuration } from "@/core/timeline";
import { ExportCancelled, exportProject, type ExportProgress } from "@/render/export-engine";
import { useEditor } from "@/store/editor";
import { getPreviewEngine } from "./Preview";
import { exportHooks } from "./useProjectLifecycle";

type State =
  | { kind: "closed" }
  | { kind: "running"; outputPath: string; startedAt: number; progress: ExportProgress | null; software: boolean }
  | { kind: "done"; outputPath: string; seconds: number }
  | { kind: "error"; message: string };

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function ExportDialog() {
  const [state, setState] = useState<State>({ kind: "closed" });
  const abort = useRef<AbortController | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (state.kind !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [state.kind]);

  async function start() {
    const api = window.reelcut;
    const s = useEditor.getState();
    if (state.kind === "running") return;
    if (!api) {
      s.pushToast("error", "Exporting needs the desktop app.");
      return;
    }
    const project = s.history.present;
    if (timelineDuration(project.clips) <= 0) {
      s.pushToast("error", "Add some clips before exporting.");
      return;
    }
    if (project.clips.some((c) => s.media[c.assetId]?.status !== "ready")) {
      s.pushToast("error", "Wait until all clips have finished importing (or remove the red ones) before exporting.");
      return;
    }
    const outputPath = await api.chooseExportPath(safeFileName(project.name));
    if (!outputPath) return;
    getPreviewEngine()?.pause();
    const controller = new AbortController();
    abort.current = controller;
    const startedAt = Date.now();
    setNow(startedAt);
    setState({ kind: "running", outputPath, startedAt, progress: null, software: false });
    try {
      const path = await exportProject({
        project,
        media: s.media,
        outputPath,
        signal: controller.signal,
        onProgress: (progress) => setState((st) => (st.kind === "running" ? { ...st, progress } : st)),
        onSoftwareFallback: () => setState((st) => (st.kind === "running" ? { ...st, software: true } : st)),
      });
      setState({ kind: "done", outputPath: path, seconds: (Date.now() - startedAt) / 1000 });
    } catch (err) {
      if (err instanceof ExportCancelled || controller.signal.aborted) setState({ kind: "closed" });
      else setState({ kind: "error", message: err instanceof Error ? err.message : String(err) });
    } finally {
      abort.current = null;
    }
  }

  // Let the menu (Cmd/Ctrl+E) and toolbar open the export flow.
  useEffect(() => {
    exportHooks.open = () => void start();
    return () => {
      exportHooks.open = null;
    };
  });

  if (state.kind === "closed") return null;

  const fileName = (p: string) => p.split(/[\\/]/).pop();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="Export" data-testid="export-dialog">
      <div className="w-[440px] rounded-xl border border-border bg-panel p-6 shadow-2xl">
        {state.kind === "running" && (
          <>
            <h2 className="text-base font-semibold">Exporting…</h2>
            <p className="mt-1 truncate text-xs text-muted" title={state.outputPath}>
              {fileName(state.outputPath)}
            </p>
            <div className="mt-4 h-2 overflow-hidden rounded bg-black/40">
              <div className="h-full bg-accent transition-[width] duration-300" style={{ width: `${(state.progress?.fraction ?? 0) * 100}%` }} data-testid="export-progress" />
            </div>
            <div className="mt-2 flex justify-between font-mono text-xs text-muted">
              <span data-testid="export-percent">{Math.floor((state.progress?.fraction ?? 0) * 100)}%</span>
              <span>
                {state.progress?.phase === "audio"
                  ? "Mixing audio…"
                  : `Frame ${state.progress?.framesDone ?? 0} / ${state.progress?.framesTotal ?? "…"}`}
              </span>
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted">
              <span>Elapsed {formatDuration((now - state.startedAt) / 1000)}</span>
              <span>
                {state.progress && state.progress.fraction > 0.02
                  ? `About ${formatDuration(((now - state.startedAt) / 1000 / state.progress.fraction) * (1 - state.progress.fraction))} left`
                  : "Estimating…"}
              </span>
            </div>
            {state.software && (
              <p className="mt-3 rounded bg-amber-900/40 px-2 py-1.5 text-xs text-amber-200">
                Hardware video encoding isn&apos;t available, so this export uses the CPU and may be slower.
              </p>
            )}
            <div className="mt-5 flex justify-end">
              <button type="button" className="rounded border border-border px-3 py-1.5 text-sm hover:bg-panel-2" onClick={() => abort.current?.abort()}>
                Cancel
              </button>
            </div>
          </>
        )}
        {state.kind === "done" && (
          <>
            <h2 className="text-base font-semibold">Export finished</h2>
            <p className="mt-1 truncate text-sm text-muted" title={state.outputPath} data-testid="export-done">
              {fileName(state.outputPath)} · {formatDuration(state.seconds)} to export ·{" "}
              {formatTimecode(timelineDuration(useEditor.getState().history.present.clips), useEditor.getState().history.present.fps)}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="rounded border border-border px-3 py-1.5 text-sm hover:bg-panel-2" onClick={() => void window.reelcut?.showInFolder(state.outputPath)}>
                Show in folder
              </button>
              <button type="button" className="rounded border border-border px-3 py-1.5 text-sm hover:bg-panel-2" onClick={() => void window.reelcut?.openFile(state.outputPath)}>
                Open
              </button>
              <button type="button" className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white" onClick={() => setState({ kind: "closed" })}>
                Done
              </button>
            </div>
          </>
        )}
        {state.kind === "error" && (
          <>
            <h2 className="text-base font-semibold text-red-300">Export failed</h2>
            <p className="mt-2 break-words text-sm text-muted" data-testid="export-error">
              {state.message}
            </p>
            <div className="mt-5 flex justify-end">
              <button type="button" className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white" onClick={() => setState({ kind: "closed" })}>
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
