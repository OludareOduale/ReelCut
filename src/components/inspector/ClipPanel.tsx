"use client";

import { clampReframe, defaultReframe, fillZoom, MAX_ZOOM_OVER_FILL, outputSize } from "@/core/reframe";
import { MAX_VOLUME, formatVolume } from "@/core/audio";
import { formatTimecode } from "@/core/time";
import { clipDuration, updateClip } from "@/core/timeline";
import type { Clip, MediaAsset, Reframe } from "@/core/types";
import { useEditor, useProject } from "@/store/editor";
import { Row, Section, Slider, SmallButton } from "./controls";

export function ClipPanel({ clip, asset }: { clip: Clip; asset: MediaAsset }) {
  const project = useProject();
  const { edit, endEdit } = useEditor.getState();
  const src = { w: asset.width, h: asset.height };
  const out = outputSize(project.aspect);
  const fill = fillZoom(src, out);
  const maxZoom = MAX_ZOOM_OVER_FILL * fill;

  const setReframe = (patch: Partial<Reframe>, key?: string) =>
    edit(
      (p) => ({ ...p, clips: updateClip(p.clips, clip.id, { reframe: clampReframe(src, out, { ...clip.reframe, ...patch }) }) }),
      key,
    );

  // Log-scale zoom slider 0..1000 between fit (1) and 4x fill.
  const toSlider = (z: number) => Math.round((Math.log(z) / Math.log(maxZoom)) * 1000);
  const fromSlider = (v: number) => Math.exp((v / 1000) * Math.log(maxZoom));

  return (
    <>
      <Section title="Clip">
        <div className="truncate text-sm font-medium" title={asset.originalPath}>
          {asset.name}
        </div>
        <Row label="Duration">
          <span className="font-mono text-muted">{formatTimecode(clipDuration(clip), project.fps)}</span>
        </Row>
        <Row label="Source">
          <span className="font-mono text-muted">
            {asset.width}×{asset.height} · {Math.round(asset.fps * 100) / 100} fps
          </span>
        </Row>
      </Section>
      <Section title="Audio">
        {asset.hasAudio ? (
          <>
            <Row label="Volume">
              <Slider
                label="Volume"
                min={0}
                max={MAX_VOLUME}
                step={0.01}
                value={clip.volume}
                onChange={(volume) => edit((p) => ({ ...p, clips: updateClip(p.clips, clip.id, { volume }) }), `volume:${clip.id}`)}
                onCommit={endEdit}
                display={`${Math.round(clip.volume * 100)}%`}
              />
            </Row>
            <Row label="Mute">
              <input
                type="checkbox"
                className="accent-accent"
                checked={clip.muted}
                aria-label="Mute clip"
                onChange={(e) => edit((p) => ({ ...p, clips: updateClip(p.clips, clip.id, { muted: e.target.checked }) }))}
              />
              <span className="text-muted">{formatVolume(clip)}</span>
            </Row>
            <div className="pl-[92px]">
              <SmallButton onClick={() => edit((p) => ({ ...p, clips: updateClip(p.clips, clip.id, { volume: 1, muted: false }) }))}>Reset to 100%</SmallButton>
            </div>
          </>
        ) : (
          <p className="text-xs text-muted">This clip has no audio.</p>
        )}
      </Section>
      <Section title="Framing">
        <Row label="Zoom">
          <Slider
            label="Zoom"
            min={0}
            max={1000}
            step={1}
            value={toSlider(clip.reframe.zoom)}
            onChange={(v) => setReframe({ zoom: fromSlider(v) }, `zoom:${clip.id}`)}
            onCommit={endEdit}
            display={`${Math.round((clip.reframe.zoom / fill) * 100)}%`}
          />
        </Row>
        <Row label="Horizontal">
          <Slider
            label="Horizontal position"
            min={-1}
            max={1}
            step={0.01}
            value={clip.reframe.offsetX}
            onChange={(offsetX) => setReframe({ offsetX }, `offx:${clip.id}`)}
            onCommit={endEdit}
            display={clip.reframe.offsetX.toFixed(2)}
          />
        </Row>
        <Row label="Vertical">
          <Slider
            label="Vertical position"
            min={-1}
            max={1}
            step={0.01}
            value={clip.reframe.offsetY}
            onChange={(offsetY) => setReframe({ offsetY }, `offy:${clip.id}`)}
            onCommit={endEdit}
            display={clip.reframe.offsetY.toFixed(2)}
          />
        </Row>
        <div className="flex gap-2 pl-[92px]">
          <SmallButton onClick={() => setReframe(defaultReframe(src, out))} title="Cover the frame, centred">
            Fill
          </SmallButton>
          <SmallButton onClick={() => setReframe({ zoom: 1, offsetX: 0, offsetY: 0 })} title="Show the whole frame">
            Fit
          </SmallButton>
          <SmallButton onClick={() => setReframe({ offsetX: 0, offsetY: 0 })}>Centre</SmallButton>
        </div>
        <p className="text-xs text-muted">100% = fills the frame. Drag in the preview to pan.</p>
      </Section>
    </>
  );
}
