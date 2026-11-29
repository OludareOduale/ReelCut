"use client";

import { formatTimecode } from "@/core/time";
import { timelineDuration } from "@/core/timeline";
import { useEditor, useProject } from "@/store/editor";
import { DropOverlay } from "./DropOverlay";
import { Toasts } from "./Toasts";
import { Timeline } from "./timeline/Timeline";
import { Toolbar } from "./Toolbar";

/**
 * Top-level editor layout: toolbar, preview (centre), inspector (right),
 * timeline (bottom).
 */
export function EditorShell() {
  const project = useProject();
  const total = timelineDuration(project.clips);
  const playheadSec = useEditor((s) => s.playheadSec);

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_300px] grid-rows-[44px_minmax(0,1fr)_200px] bg-bg text-fg">
      <Toolbar />

      <main className="flex min-h-0 flex-col items-center justify-center gap-3 p-4" aria-label="Preview">
        <div className="flex aspect-[9/16] h-full max-h-full items-center justify-center rounded-md border border-border bg-black px-6 text-center text-sm text-muted">
          {project.clips.length ? "Preview arrives in F4" : "Drop videos here or click Import…"}
        </div>
        <div className="font-mono text-xs text-muted">
          {formatTimecode(playheadSec, project.fps)} / {formatTimecode(total, project.fps)}
        </div>
      </main>

      <aside className="min-h-0 border-l border-border bg-panel p-4" aria-label="Inspector">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Inspector</h2>
        <p className="mt-3 text-sm text-muted">Select a clip or text overlay to edit its properties.</p>
      </aside>

      <section className="col-span-2 min-h-0 border-t border-border bg-panel-2 px-3 pb-2 pt-1" aria-label="Timeline">
        <Timeline />
      </section>

      <DropOverlay />
      <Toasts />
    </div>
  );
}
