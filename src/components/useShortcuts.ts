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

/** Global playback shortcuts. Editing shortcuts arrive with their features. */
export function useShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const s = useEditor.getState();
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
