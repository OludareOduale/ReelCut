"use client";

import { useEffect } from "react";
import { stepFrames } from "@/core/playback";
import { timelineDuration } from "@/core/timeline";
import { useEditor } from "@/store/editor";
import { getPreviewEngine } from "./Preview";

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

/** Global keyboard shortcuts (see SPEC.md §7). */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const s = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && !e.altKey) {
        if (key === "z" && !e.shiftKey) {
          e.preventDefault();
          s.undo();
        } else if ((key === "z" && e.shiftKey) || (key === "y" && e.ctrlKey)) {
          e.preventDefault();
          s.redo();
        }
        return;
      }
      if (e.altKey) return;
      const project = s.history.present;
      const total = timelineDuration(project.clips);
      switch (e.key) {
        case " ":
          e.preventDefault(); // also stops a focused button from being "clicked"
          getPreviewEngine()?.toggle();
          break;
        case "ArrowLeft":
        case "ArrowRight": {
          e.preventDefault();
          const dir = e.key === "ArrowLeft" ? -1 : 1;
          const frames = e.shiftKey ? project.fps : 1;
          s.seek(stepFrames(s.playheadSec, dir * frames, project.fps, total));
          break;
        }
        case "s":
        case "S":
          e.preventDefault();
          s.splitAtPlayhead();
          break;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          s.deleteSelection();
          break;
        case "t":
        case "T":
          e.preventDefault();
          s.addTextAtPlayhead();
          break;
        case "Escape":
          s.select(null);
          break;
        case "Home":
          e.preventDefault();
          s.seek(0);
          break;
        case "End":
          e.preventDefault();
          s.seek(total);
          break;
      }
    };
    // Prevent Space's keyup from activating a focused button.
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " " && !isTyping(e.target)) e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);
}
