"use client";

import { DropOverlay } from "./DropOverlay";
import { Preview } from "./Preview";
import { Toasts } from "./Toasts";
import { Timeline } from "./timeline/Timeline";
import { Toolbar } from "./Toolbar";
import { useShortcuts } from "./useShortcuts";

/**
 * Top-level editor layout: toolbar, preview (centre), inspector (right),
 * timeline (bottom).
 */
export function EditorShell() {
  useShortcuts();

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_300px] grid-rows-[44px_minmax(0,1fr)_200px] bg-bg text-fg">
      <Toolbar />

      <main className="flex min-h-0 flex-col items-center justify-center p-4" aria-label="Preview">
        <Preview />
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
