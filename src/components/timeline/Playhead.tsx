"use client";

import { useEffect, type RefObject } from "react";
import { useEditor } from "@/store/editor";
import { TIMELINE_H } from "./layout";

/**
 * The playhead line. A separate component so 60 fps playhead updates during
 * playback don't re-render the whole timeline. Keeps itself in view while playing.
 */
export function Playhead({ scrollerRef }: { scrollerRef: RefObject<HTMLDivElement | null> }) {
  const playheadSec = useEditor((s) => s.playheadSec);
  const pxPerSec = useEditor((s) => s.pxPerSec);
  const playing = useEditor((s) => s.playing);
  const x = playheadSec * pxPerSec;

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!playing || !scroller) return;
    const margin = 40;
    if (x > scroller.scrollLeft + scroller.clientWidth - margin || x < scroller.scrollLeft) {
      scroller.scrollLeft = Math.max(0, x - margin);
    }
  }, [x, playing, scrollerRef]);

  return (
    <div
      className="pointer-events-none absolute top-0 z-10 w-px bg-red-500"
      style={{ left: x, height: TIMELINE_H }}
      data-testid="playhead"
    >
      <div className="absolute -left-[5px] top-0 h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-red-500" />
    </div>
  );
}
