"use client";
/** Small form controls for the inspector. Range inputs call `onCommit` when the gesture ends. */
import type { ReactNode } from "react";

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-border px-4 py-3">
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{title}</h3>
      <div className="flex flex-col gap-2.5">{children}</div>
    </section>
  );
}

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2 text-xs" title={hint}>
      <span className="text-muted">{label}</span>
      <div className="flex min-w-0 items-center gap-2">{children}</div>
    </label>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  name,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  name: string;
}) {
  return (
    <div className="flex overflow-hidden rounded border border-border" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          onMouseUp={(e) => e.currentTarget.blur()}
          className={`px-2.5 py-1 text-xs ${o.value === value ? "bg-accent text-white" : "hover:bg-panel-2"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  onCommit,
  label,
  display,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
  label: string;
  display?: string;
}) {
  return (
    <>
      <input
        type="range"
        className="min-w-0 flex-1 accent-accent"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        onBlur={onCommit}
      />
      {display !== undefined && <span className="w-12 shrink-0 text-right font-mono tabular-nums text-muted">{display}</span>}
    </>
  );
}

export function SmallButton({ children, onClick, title }: { children: ReactNode; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      onMouseUp={(e) => e.currentTarget.blur()}
      className="rounded border border-border px-2 py-0.5 text-xs hover:bg-panel-2"
    >
      {children}
    </button>
  );
}

export function ColorInput({ value, onChange, onCommit, label }: { value: string; onChange: (v: string) => void; onCommit?: () => void; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <input
        type="color"
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        className="h-6 w-8 cursor-pointer rounded border border-border bg-transparent"
      />
      <span className="font-mono text-muted">{value}</span>
    </span>
  );
}
