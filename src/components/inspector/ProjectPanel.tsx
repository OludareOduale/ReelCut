"use client";

import { setAspect } from "@/core/project";
import { formatTimecode } from "@/core/time";
import { timelineDuration } from "@/core/timeline";
import type { AspectRatio, Fps } from "@/core/types";
import { useEditor, useProject } from "@/store/editor";
import { ColorInput, Row, Section, Segmented } from "./controls";

export function ProjectPanel() {
  const project = useProject();
  const { edit, endEdit } = useEditor.getState();
  return (
    <>
      <Section title="Project">
        <Row label="Aspect">
          <Segmented<AspectRatio>
            name="Aspect ratio"
            value={project.aspect}
            options={[
              { value: "9:16", label: "9:16" },
              { value: "1:1", label: "1:1" },
              { value: "16:9", label: "16:9" },
            ]}
            onChange={(aspect) => edit((p) => setAspect(p, aspect))}
          />
        </Row>
        <Row label="Frame rate">
          <Segmented<Fps>
            name="Frame rate"
            value={project.fps}
            options={[
              { value: 30, label: "30 fps" },
              { value: 60, label: "60 fps" },
            ]}
            onChange={(fps) => edit((p) => ({ ...p, fps }))}
          />
        </Row>
        <Row label="Duration">
          <span className="font-mono text-muted">{formatTimecode(timelineDuration(project.clips), project.fps)}</span>
        </Row>
      </Section>
      <Section title="Background">
        <Row label="Fill" hint="What shows behind a clip that doesn't fill the frame">
          <Segmented
            name="Background"
            value={project.background.mode}
            options={[
              { value: "blur", label: "Blurred" },
              { value: "color", label: "Colour" },
            ]}
            onChange={(mode) => edit((p) => ({ ...p, background: { ...p.background, mode } }))}
          />
        </Row>
        {project.background.mode === "color" && (
          <Row label="Colour">
            <ColorInput
              label="Background colour"
              value={project.background.color}
              onChange={(color) => edit((p) => ({ ...p, background: { ...p.background, color } }), "bg-color")}
              onCommit={endEdit}
            />
          </Row>
        )}
      </Section>
      <p className="px-4 py-3 text-xs leading-relaxed text-muted">
        Select a clip to frame it. Drag in the preview to pan, scroll to zoom, double-click to reset.
      </p>
    </>
  );
}
