"use client";

import { DropOverlay } from "./DropOverlay";
import { ExportDialog } from "./ExportDialog";
import { Inspector } from "./inspector/Inspector";
import { Preview } from "./Preview";
import { Toasts } from "./Toasts";
import { Timeline } from "./timeline/Timeline";
import { Toolbar } from "./Toolbar";
import { StartPanel } from "./StartPanel";
import { useProjectLifecycle } from "./useProjectLifecycle";
import { useShortcuts } from "./useShortcuts";

/**
 * Top-level editor layout: toolbar, preview (centre), inspector (right),
 * timeline (bottom).
 */
export function EditorShell() {
  useShortcuts();
  useProjectLifecycle();

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_300px] grid-rows-[44px_minmax(0,1fr)_200px] bg-bg text-fg">
      <Toolbar />

      <main className="relative flex min-h-0 flex-col items-center justify-center p-4" aria-label="Preview">
        <Preview />
        <StartPanel />
      </main>

      <Inspector />

      <section className="col-span-2 min-h-0 border-t border-border bg-panel-2 px-3 pb-2 pt-1" aria-label="Timeline">
        <Timeline />
      </section>

      <DropOverlay />
      <ExportDialog />
      <Toasts />
    </div>
  );
}
