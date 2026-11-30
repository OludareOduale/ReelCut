"use client";

import { useEditor, useProject } from "@/store/editor";
import { ClipPanel } from "./ClipPanel";
import { OverlayPanel } from "./OverlayPanel";
import { ProjectPanel } from "./ProjectPanel";

export function Inspector() {
  const project = useProject();
  const selection = useEditor((s) => s.selection);

  let body = <ProjectPanel />;
  if (selection?.kind === "clip") {
    const clip = project.clips.find((c) => c.id === selection.id);
    const asset = clip && project.assets.find((a) => a.id === clip.assetId);
    if (clip && asset) body = <ClipPanel clip={clip} asset={asset} />;
  } else if (selection?.kind === "overlay") {
    const overlay = project.overlays.find((o) => o.id === selection.id);
    if (overlay) body = <OverlayPanel overlay={overlay} />;
  }
  return (
    <aside className="min-h-0 overflow-y-auto border-l border-border bg-panel" aria-label="Inspector" data-testid="inspector">
      {body}
    </aside>
  );
}
