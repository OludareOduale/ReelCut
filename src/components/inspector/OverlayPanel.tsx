"use client";

import { applyStylePreset, setOverlayTiming, updateOverlay, type OverlayPatch, type StylePreset } from "@/core/overlays";
import { timelineDuration } from "@/core/timeline";
import { FONT_FAMILIES, type FontFamily, type TextOverlay } from "@/core/types";
import { useEditor, useProject } from "@/store/editor";
import { ColorInput, Row, Section, Slider, SmallButton } from "./controls";

export function OverlayPanel({ overlay }: { overlay: TextOverlay }) {
  const project = useProject();
  const { edit, endEdit, deleteSelection } = useEditor.getState();
  const total = timelineDuration(project.clips);
  const id = overlay.id;

  const patch = (p: OverlayPatch, key?: string) => edit((pr) => ({ ...pr, overlays: updateOverlay(pr.overlays, id, p) }), key);
  const preset = (name: StylePreset) =>
    edit((pr) => ({ ...pr, overlays: pr.overlays.map((o) => (o.id === id ? applyStylePreset(o, name) : o)) }));
  const timing = (start: number, end: number) =>
    edit((pr) => ({ ...pr, overlays: pr.overlays.map((o) => (o.id === id ? setOverlayTiming(o, start, end, total) : o)) }));

  return (
    <>
      <Section title="Text">
        <textarea
          className="h-20 w-full resize-y rounded border border-border bg-bg p-2 text-sm outline-none focus:border-accent"
          value={overlay.text}
          aria-label="Overlay text"
          placeholder="Type your text"
          onChange={(e) => patch({ text: e.target.value }, `text:${id}`)}
          onBlur={endEdit}
        />
        <div className="flex flex-wrap gap-1.5">
          <SmallButton onClick={() => preset("plain")}>Plain</SmallButton>
          <SmallButton onClick={() => preset("outlined")}>Outlined</SmallButton>
          <SmallButton onClick={() => preset("captionBox")}>Caption box</SmallButton>
        </div>
      </Section>

      <Section title="Style">
        <Row label="Font">
          <select
            className="min-w-0 flex-1 rounded border border-border bg-bg px-1.5 py-1 text-xs"
            value={overlay.fontFamily}
            aria-label="Font"
            onChange={(e) => patch({ fontFamily: e.target.value as FontFamily })}
            style={{ fontFamily: overlay.fontFamily }}
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f} value={f} style={{ fontFamily: f }}>
                {f}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Size">
          <Slider label="Font size" min={16} max={200} step={1} value={overlay.fontSizePx} onChange={(v) => patch({ fontSizePx: v }, `size:${id}`)} onCommit={endEdit} display={`${overlay.fontSizePx}px`} />
        </Row>
        <Row label="Colour">
          <ColorInput label="Text colour" value={overlay.color} onChange={(color) => patch({ color }, `color:${id}`)} onCommit={endEdit} />
        </Row>
      </Section>

      <Section title="Outline">
        <Row label="Outline">
          <input type="checkbox" className="accent-accent" checked={overlay.outline.enabled} aria-label="Outline" onChange={(e) => patch({ outline: { enabled: e.target.checked } })} />
        </Row>
        {overlay.outline.enabled && (
          <>
            <Row label="Colour">
              <ColorInput label="Outline colour" value={overlay.outline.color} onChange={(color) => patch({ outline: { color } }, `ocolor:${id}`)} onCommit={endEdit} />
            </Row>
            <Row label="Width">
              <Slider label="Outline width" min={0} max={20} step={1} value={overlay.outline.widthPx} onChange={(v) => patch({ outline: { widthPx: v } }, `owidth:${id}`)} onCommit={endEdit} display={`${overlay.outline.widthPx}px`} />
            </Row>
          </>
        )}
      </Section>

      <Section title="Background box">
        <Row label="Box">
          <input type="checkbox" className="accent-accent" checked={overlay.box.enabled} aria-label="Background box" onChange={(e) => patch({ box: { enabled: e.target.checked } })} />
        </Row>
        {overlay.box.enabled && (
          <>
            <Row label="Colour">
              <ColorInput label="Box colour" value={overlay.box.color} onChange={(color) => patch({ box: { color } }, `bcolor:${id}`)} onCommit={endEdit} />
            </Row>
            <Row label="Opacity">
              <Slider label="Box opacity" min={0} max={1} step={0.05} value={overlay.box.opacity} onChange={(v) => patch({ box: { opacity: v } }, `bop:${id}`)} onCommit={endEdit} display={`${Math.round(overlay.box.opacity * 100)}%`} />
            </Row>
            <Row label="Padding">
              <Slider label="Box padding" min={0} max={80} step={1} value={overlay.box.paddingPx} onChange={(v) => patch({ box: { paddingPx: v } }, `bpad:${id}`)} onCommit={endEdit} display={`${overlay.box.paddingPx}px`} />
            </Row>
            <Row label="Corners">
              <Slider label="Box corner radius" min={0} max={60} step={1} value={overlay.box.radiusPx} onChange={(v) => patch({ box: { radiusPx: v } }, `brad:${id}`)} onCommit={endEdit} display={`${overlay.box.radiusPx}px`} />
            </Row>
          </>
        )}
      </Section>

      <Section title="Position & timing">
        <Row label="Horizontal">
          <Slider label="Text horizontal position" min={0} max={1} step={0.005} value={overlay.x} onChange={(x) => patch({ x }, `x:${id}`)} onCommit={endEdit} display={`${Math.round(overlay.x * 100)}%`} />
        </Row>
        <Row label="Vertical">
          <Slider label="Text vertical position" min={0} max={1} step={0.005} value={overlay.y} onChange={(y) => patch({ y }, `y:${id}`)} onCommit={endEdit} display={`${Math.round(overlay.y * 100)}%`} />
        </Row>
        <Row label="Start (s)">
          <NumberField label="Start time" value={overlay.startSec} onCommit={(v) => timing(v, overlay.endSec)} />
        </Row>
        <Row label="End (s)">
          <NumberField label="End time" value={overlay.endSec} onCommit={(v) => timing(overlay.startSec, v)} />
        </Row>
        <div className="flex gap-2 pl-[92px]">
          <SmallButton onClick={() => patch({ x: 0.5, y: 0.5 })}>Centre</SmallButton>
          <SmallButton onClick={() => deleteSelection()}>Delete text</SmallButton>
        </div>
      </Section>
    </>
  );
}

/** Seconds input that commits on Enter or blur. Keyed on value so it resets after external changes. */
function NumberField({ value, onCommit, label }: { value: number; onCommit: (v: number) => void; label: string }) {
  return (
    <input
      key={value}
      type="number"
      step={0.1}
      min={0}
      defaultValue={value.toFixed(2)}
      aria-label={label}
      className="w-24 rounded border border-border bg-bg px-1.5 py-1 font-mono text-xs"
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      onBlur={(e) => {
        const v = Number(e.target.value);
        if (Number.isFinite(v) && v.toFixed(2) !== value.toFixed(2)) onCommit(v);
      }}
    />
  );
}
