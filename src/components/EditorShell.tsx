"use client";

import { formatTimecode } from "@/core/time";
import { timelineDuration } from "@/core/timeline";
import { useProject } from "@/store/editor";
import { ClipList } from "./ClipList";
import { DropOverlay } from "./DropOverlay";
import { Toasts } from "./Toasts";
import { Toolbar } from "./Toolbar";

/**
 * Top-level editor layout: toolbar, preview (centre), inspector (right),
 * timeline (bottom).
 */
export function EditorShell() {
  const project = useProject();
  const total = timelineDuration(project.clips);

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_300px] grid-rows-[44px_minmax(0,1fr)_260px] bg-bg text-fg">
      <Toolbar />

      <main className="flex min-h-0 flex-col items-center justify-center gap-3 p-4" aria-label="Preview">
        <div className="flex aspect-[9/16] h-full max-h-full items-center justify-center rounded-md border border-border bg-black px-6 text-center text-sm text-muted">
          {project.clips.length ? "Preview arrives in F4" : "Drop videos here or click Import…"}
        </div>
        <div className="font-mono text-xs text-muted">
          {formatTimecode(0, project.fps)} / {formatTimecode(total, project.fps)}
        </div>
      </main>

      <aside className="min-h-0 border-l border-border bg-panel p-4" aria-label="Inspector">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Inspector</h2>
        <p className="mt-3 text-sm text-muted">Select a clip or text overlay to edit its properties.</p>
      </aside>

      <section className="col-span-2 min-h-0 border-t border-border bg-panel-2 p-3" aria-label="Timeline">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Timeline</h2>
        <ClipList />
      </section>

      <DropOverlay />
      <Toasts />
    </div>
  );
}
