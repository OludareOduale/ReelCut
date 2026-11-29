"use client";

import { importPaths } from "@/lib/import-media";
import { useCanRedo, useCanUndo, useEditor, useProject } from "@/store/editor";

export function Toolbar() {
  const project = useProject();
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  const { undo, redo } = useEditor.getState();

  const onImport = async () => {
    const api = window.reelcut;
    if (!api) {
      useEditor.getState().pushToast("error", "Importing needs the desktop app. Run `npm run electron:dev`.");
      return;
    }
    const paths = await api.openMediaDialog();
    if (paths.length) await importPaths(paths);
  };

  return (
    <header className="col-span-2 flex items-center gap-3 border-b border-border bg-panel px-4">
      <span className="font-semibold tracking-tight">ReelCut</span>
      <span className="text-sm text-muted">{project.name}</span>
      <div className="ml-4 flex gap-1">
        <ToolbarButton label="Undo" onClick={undo} disabled={!canUndo} />
        <ToolbarButton label="Redo" onClick={redo} disabled={!canRedo} />
      </div>
      <div className="ml-auto flex gap-2">
        <ToolbarButton label="Import…" onClick={onImport} />
        <ToolbarButton label="Export…" primary disabled />
      </div>
    </header>
  );
}

export function ToolbarButton({
  label,
  onClick,
  primary = false,
  disabled = false,
}: {
  label: string;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={
        (primary
          ? "rounded bg-accent px-3 py-1 text-sm font-medium text-white hover:brightness-110"
          : "rounded border border-border px-3 py-1 text-sm hover:bg-panel-2") +
        " disabled:cursor-not-allowed disabled:opacity-40"
      }
    >
      {label}
    </button>
  );
}
