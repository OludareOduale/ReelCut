"use client";

import { useEffect } from "react";
import { importPaths } from "@/lib/import-media";
import {
  AUTOSAVE_INTERVAL_MS,
  autosaveNow,
  handleCloseRequest,
  newProject,
  openProject,
  recoverUntitledOnLaunch,
  saveProject,
} from "@/lib/project-files";
import { useEditor, useIsDirty, useProject } from "@/store/editor";
import { isTyping } from "./useShortcuts";

/** Text-field-aware undo/redo: edit the text when typing, the project otherwise. */
function undoRedo(redo: boolean) {
  if (isTyping(document.activeElement)) {
    document.execCommand(redo ? "redo" : "undo");
    return;
  }
  const s = useEditor.getState();
  if (redo) s.redo();
  else s.undo();
}

export async function runImportDialog(): Promise<void> {
  const api = window.reelcut;
  if (!api) {
    useEditor.getState().pushToast("error", "Importing needs the desktop app. Run `npm run electron:dev`.");
    return;
  }
  const paths = await api.openMediaDialog();
  if (paths.length) await importPaths(paths);
}

/** Exported for the toolbar and menu; set by the export dialog (F11). */
export const exportHooks: { open: (() => void) | null } = { open: null };

/** Menu commands, window title, unsaved-changes tracking, autosave and crash recovery. */
export function useProjectLifecycle(): void {
  const project = useProject();
  const dirty = useIsDirty();
  const projectPath = useEditor((s) => s.projectPath);

  useEffect(() => {
    document.title = `${dirty ? "• " : ""}${project.name} — ReelCut`;
    window.reelcut?.setDirty(dirty);
  }, [dirty, project.name, projectPath]);

  useEffect(() => {
    const api = window.reelcut;
    if (!api) return;
    const offMenu = api.onMenuCommand((command) => {
      switch (command) {
        case "new":
          void newProject();
          break;
        case "open":
          void openProject();
          break;
        case "save":
          void saveProject(false);
          break;
        case "saveAs":
          void saveProject(true);
          break;
        case "import":
          void runImportDialog();
          break;
        case "export":
          exportHooks.open?.();
          break;
        case "undo":
          undoRedo(false);
          break;
        case "redo":
          undoRedo(true);
          break;
      }
    });
    const offClose = api.onCloseRequested(() => void handleCloseRequest());
    const timer = setInterval(() => void autosaveNow(), AUTOSAVE_INTERVAL_MS);
    void recoverUntitledOnLaunch();
    return () => {
      offMenu();
      offClose();
      clearInterval(timer);
    };
  }, []);
}
