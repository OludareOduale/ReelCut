import { formatTimecode } from "@/core/time";

/**
 * Top-level editor layout: toolbar, preview (centre), inspector (right),
 * timeline (bottom). Panels are placeholders until their features land.
 */
export function EditorShell() {
  return (
    <div className="grid h-full grid-rows-[44px_minmax(0,1fr)_260px] grid-cols-[minmax(0,1fr)_300px] bg-bg text-fg">
      <header className="col-span-2 flex items-center gap-3 border-b border-border bg-panel px-4">
        <span className="font-semibold tracking-tight">ReelCut</span>
        <span className="text-sm text-muted">Untitled project</span>
        <div className="ml-auto flex gap-2">
          <ToolbarButton label="Import…" />
          <ToolbarButton label="Export…" primary />
        </div>
      </header>

      <main className="flex min-h-0 flex-col items-center justify-center gap-3 p-4" aria-label="Preview">
        <div className="flex aspect-[9/16] h-full max-h-full items-center justify-center rounded-md border border-border bg-black text-sm text-muted">
          Drop videos to start
        </div>
        <div className="font-mono text-xs text-muted">
          {formatTimecode(0, 30)} / {formatTimecode(0, 30)}
        </div>
      </main>

      <aside className="min-h-0 border-l border-border bg-panel p-4" aria-label="Inspector">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Inspector</h2>
        <p className="mt-3 text-sm text-muted">Select a clip or text overlay to edit its properties.</p>
      </aside>

      <section className="col-span-2 min-h-0 border-t border-border bg-panel-2 p-3" aria-label="Timeline">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Timeline</h2>
        <div className="mt-3 flex h-20 items-center justify-center rounded border border-dashed border-border text-sm text-muted">
          No clips yet
        </div>
      </section>
    </div>
  );
}

function ToolbarButton({ label, primary = false }: { label: string; primary?: boolean }) {
  return (
    <button
      type="button"
      className={
        primary
          ? "rounded bg-accent px-3 py-1 text-sm font-medium text-white hover:brightness-110"
          : "rounded border border-border px-3 py-1 text-sm hover:bg-panel-2"
      }
    >
      {label}
    </button>
  );
}
