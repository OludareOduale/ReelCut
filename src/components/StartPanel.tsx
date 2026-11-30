"use client";

import { useEffect, useState } from "react";
import type { RecentProject } from "@/core/recents";
import { openProject } from "@/lib/project-files";
import { useProject } from "@/store/editor";
import { runImportDialog } from "./useProjectLifecycle";

/** Shown over the preview while the project is empty: import, open and recent projects. */
export function StartPanel() {
  const project = useProject();
  const [recents, setRecents] = useState<(RecentProject & { exists: boolean })[]>([]);
  const empty = project.assets.length === 0 && project.clips.length === 0;

  useEffect(() => {
    if (!empty) return;
    void window.reelcut?.recentProjects().then(setRecents);
  }, [empty]);

  if (!empty) return null;
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-bg/85 backdrop-blur-sm" data-testid="start-panel">
      <div className="w-[420px] max-w-[90%] rounded-xl border border-border bg-panel p-6 shadow-2xl">
        <h1 className="text-lg font-semibold">ReelCut</h1>
        <p className="mt-1 text-sm text-muted">Drop videos anywhere, or start here.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white hover:brightness-110" onClick={() => void runImportDialog()}>
            Import videos…
          </button>
          <button type="button" className="rounded border border-border px-3 py-1.5 text-sm hover:bg-panel-2" onClick={() => void openProject()}>
            Open project…
          </button>
        </div>
        {recents.length > 0 && (
          <div className="mt-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted">Recent projects</h2>
            <ul className="mt-2 flex flex-col" data-testid="recent-projects">
              {recents.map((r) => (
                <li key={r.path}>
                  <button
                    type="button"
                    disabled={!r.exists}
                    onClick={() => void openProject(r.path)}
                    className="flex w-full flex-col items-start rounded px-2 py-1.5 text-left hover:bg-panel-2 disabled:opacity-40"
                    title={r.exists ? r.path : `Missing: ${r.path}`}
                  >
                    <span className="text-sm">{r.name}</span>
                    <span className="w-full truncate text-[11px] text-muted">{r.path}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
