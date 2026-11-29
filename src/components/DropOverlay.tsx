"use client";

import { useEffect, useState } from "react";
import { importPaths } from "@/lib/import-media";

/** Full-window drop target for video files. */
export function DropOverlay() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    let depth = 0; // dragenter/leave fire for every child element

    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setActive(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setActive(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setActive(false);
      const api = window.reelcut;
      const files = Array.from(e.dataTransfer?.files ?? []);
      const paths = api ? files.map((f) => api.getPathForFile(f)).filter(Boolean) : [];
      void importPaths(api ? paths : files.map((f) => f.name));
    };

    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  if (!active) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-accent/15 backdrop-blur-[1px]">
      <div className="rounded-xl border-2 border-dashed border-accent bg-panel/90 px-10 py-8 text-lg font-medium">
        Drop videos to import
      </div>
    </div>
  );
}
