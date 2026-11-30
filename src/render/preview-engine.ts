"use client";
/**
 * Plays the timeline into a canvas.
 *
 * Two hidden <video> "decks" alternate: the active deck plays the current clip while
 * the standby deck loads and seeks to the next clip PREROLL_SEC before the cut, so
 * cuts (even between two parts of the same file) don't stall. While a clip plays, its
 * video element is the clock, which keeps the picture in sync with its audio.
 * Clips whose media isn't ready yet play as a placeholder on a wall clock.
 */
import { mediaUrl } from "@/core/media-url";
import { CUT_FADE_SEC, clipGain } from "@/core/audio";
import { activeOverlays } from "@/core/overlays";
import { displayTime, reachedOut, shouldPreroll, timelineTimeOf } from "@/core/playback";
import { outputSize } from "@/core/reframe";
import { clipStartTimes, locate, timelineDuration } from "@/core/timeline";
import type { Clip, MediaRuntime, Project } from "@/core/types";
import { drawFrame } from "./compositor";

export interface EngineState {
  project: Project;
  media: Record<string, MediaRuntime>;
  playheadSec: number;
}

export interface EngineCallbacks {
  getState: () => EngineState;
  /** Playback moved the playhead (not a user seek). */
  onTime: (sec: number) => void;
  onPlayingChange: (playing: boolean) => void;
}

interface Deck {
  video: HTMLVideoElement;
  editPath: string | null;
  gain: GainNode | null;
  /** Last gain target scheduled on `gain` (avoids rescheduling every frame). */
  targetGain: number;
  /** Clip this deck is prepared for (standby) or playing (active). */
  clipId: string | null;
}

export interface PreviewStats {
  /** Delay between reaching a cut and the next clip's video advancing, per cut. */
  cutGapsMs: number[];
  /** Time from a paused-frame request to the frame being painted (last 50). */
  frameRenderMs: number[];
}

const HAVE_CURRENT_DATA = 2;

function waitFor(video: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error(video.error?.message || "Video could not be loaded"));
    };
    const cleanup = () => {
      video.removeEventListener(event, ok);
      video.removeEventListener("error", fail);
    };
    video.addEventListener(event, ok, { once: true });
    video.addEventListener("error", fail, { once: true });
  });
}

export class PreviewEngine {
  readonly stats: PreviewStats = { cutGapsMs: [], frameRenderMs: [] };
  private readonly ctx: CanvasRenderingContext2D;
  private readonly decks: [Deck, Deck];
  private active = 0;
  private audio: AudioContext | null = null;
  private playing = false;
  private raf = 0;
  /** Wall-clock playback for clips without ready media. */
  private wall: { clipId: string; startSec: number; startedAt: number } | null = null;
  /** Coalesced paused-frame requests: only the latest time is rendered. */
  private pendingFrame: number | null = null;
  private pendingSince = 0;
  private rendering = false;
  private cutStartedAt: number | null = null;
  private generation = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly cb: EngineCallbacks,
  ) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;
    this.decks = [this.createDeck(), this.createDeck()];
  }

  private createDeck(): Deck {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous"; // media:// sends CORS headers; keeps the canvas untainted
    video.preload = "auto";
    video.playsInline = true;
    return { video, editPath: null, gain: null, targetGain: -1, clipId: null };
  }

  destroy(): void {
    this.pause();
    this.generation++;
    for (const d of this.decks) {
      d.video.removeAttribute("src");
      d.video.load();
    }
    void this.audio?.close();
  }

  isPlaying(): boolean {
    return this.playing;
  }

  // ---------------------------------------------------------------- drawing

  private out() {
    return outputSize(this.cb.getState().project.aspect);
  }

  private paint(t: number, clip: Clip | null, deck: Deck | null, placeholder?: string) {
    const { project } = this.cb.getState();
    const out = this.out();
    this.ctx.setTransform(this.canvas.width / out.w, 0, 0, this.canvas.height / out.h, 0, 0);
    const v = deck?.video;
    const frame =
      clip && v && v.readyState >= HAVE_CURRENT_DATA && v.videoWidth > 0
        ? { reframe: clip.reframe, frame: { image: v, width: v.videoWidth, height: v.videoHeight } }
        : null;
    const overlays = clip ? activeOverlays(project.overlays, t) : [];
    drawFrame(this.ctx, { out, background: project.background, video: frame, placeholder: frame ? undefined : placeholder, overlays });
  }

  /** Placeholder text for a clip whose media can't be shown. */
  private placeholderFor(runtime: MediaRuntime | undefined): string {
    if (!runtime || runtime.status === "probing") return "Loading…";
    if (runtime.status === "converting") return `Converting… ${Math.round((runtime.progress ?? 0) * 100)}%`;
    if (runtime.status === "error") return "Can't play this clip";
    return "Loading…";
  }

  // ---------------------------------------------------------------- decks

  private async loadDeck(deck: Deck, editPath: string): Promise<void> {
    if (deck.editPath === editPath && deck.video.readyState >= 1) return;
    deck.editPath = editPath;
    deck.video.src = mediaUrl(editPath);
    await waitFor(deck.video, "loadedmetadata");
  }

  private async seekDeck(deck: Deck, sec: number): Promise<void> {
    const v = deck.video;
    if (Math.abs(v.currentTime - sec) < 1 / 240 && v.readyState >= HAVE_CURRENT_DATA) return;
    v.currentTime = sec;
    await waitFor(v, "seeked");
  }

  /** Load a clip's media into a deck and seek to `sourceSec`. Returns false if the media isn't ready. */
  private async prepareDeck(deck: Deck, clip: Clip, sourceSec: number): Promise<boolean> {
    const runtime = this.cb.getState().media[clip.assetId];
    if (runtime?.status !== "ready" || !runtime.editPath) return false;
    deck.clipId = clip.id;
    await this.loadDeck(deck, runtime.editPath);
    await this.seekDeck(deck, sourceSec);
    return true;
  }

  // ---------------------------------------------------------------- paused frames

  /** Render the frame at timeline time `t` (coalesced; safe to call on every scrub event). */
  requestFrame(t: number): void {
    if (this.playing) return;
    if (this.pendingFrame === null) this.pendingSince = performance.now();
    this.pendingFrame = t;
    if (!this.rendering) void this.renderPending();
  }

  private async renderPending(): Promise<void> {
    this.rendering = true;
    const gen = this.generation;
    try {
      while (this.pendingFrame !== null && gen === this.generation && !this.playing) {
        const t = this.pendingFrame;
        const since = this.pendingSince;
        this.pendingFrame = null;
        const { project, media } = this.cb.getState();
        const shown = displayTime(t, project.clips, project.fps);
        const loc = locate(project.clips, shown);
        if (!loc) {
          this.paint(t, null, null, project.clips.length ? undefined : "Drop videos to start");
          continue;
        }
        const deck = this.decks[this.active];
        try {
          const ok = await this.prepareDeck(deck, loc.clip, loc.sourceSec);
          if (gen !== this.generation || this.playing) return;
          this.paint(shown, loc.clip, ok ? deck : null, this.placeholderFor(media[loc.clip.assetId]));
          this.stats.frameRenderMs = [...this.stats.frameRenderMs.slice(-49), performance.now() - since];
        } catch {
          this.paint(shown, loc.clip, null, "Can't play this clip");
        }
      }
    } finally {
      this.rendering = false;
    }
  }

  // ---------------------------------------------------------------- playback

  private ensureAudio(): void {
    if (this.audio) {
      void this.audio.resume();
      return;
    }
    this.audio = new AudioContext({ latencyHint: "interactive" });
    for (const deck of this.decks) {
      const source = this.audio.createMediaElementSource(deck.video);
      deck.gain = this.audio.createGain();
      source.connect(deck.gain).connect(this.audio.destination);
    }
  }

  /** Follow volume/mute changes smoothly (10 ms time constant). */
  private applyGain(deck: Deck, clip: Clip) {
    const target = clipGain(clip);
    if (!deck.gain || !this.audio || deck.targetGain === target) return;
    deck.gain.gain.setTargetAtTime(target, this.audio.currentTime, CUT_FADE_SEC);
    deck.targetGain = target;
  }

  /** Short linear ramp, used at cuts so there is no click. */
  private rampGain(deck: Deck, to: number) {
    if (!deck.gain || !this.audio) return;
    const now = this.audio.currentTime;
    const g = deck.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(to, now + CUT_FADE_SEC);
    deck.targetGain = to;
  }

  async play(): Promise<void> {
    if (this.playing) return;
    const { project, playheadSec } = this.cb.getState();
    const total = timelineDuration(project.clips);
    if (total <= 0) return;
    this.ensureAudio();
    const start = playheadSec >= total - 1 / project.fps ? 0 : playheadSec;
    this.playing = true;
    this.cb.onPlayingChange(true);
    await this.startAt(start);
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    for (const d of this.decks) d.video.pause();
    this.wall = null;
    this.cb.onPlayingChange(false);
    this.requestFrame(this.cb.getState().playheadSec);
  }

  toggle(): void {
    if (this.playing) this.pause();
    else void this.play();
  }

  /** User seek. While playing, playback continues from the new time. */
  seek(t: number): void {
    if (this.playing) void this.startAt(t);
    else this.requestFrame(t);
  }

  private async startAt(t: number): Promise<void> {
    const gen = ++this.generation;
    cancelAnimationFrame(this.raf);
    for (const d of this.decks) {
      d.video.pause();
      d.clipId = null;
    }
    this.wall = null;
    const { project } = this.cb.getState();
    const loc = locate(project.clips, t);
    if (!loc) {
      this.pause();
      return;
    }
    const deck = this.decks[this.active];
    let ok = false;
    try {
      ok = await this.prepareDeck(deck, loc.clip, loc.sourceSec);
    } catch {
      ok = false;
    }
    if (gen !== this.generation || !this.playing) return;
    if (ok) {
      if (deck.gain) deck.gain.gain.value = 0;
      this.rampGain(deck, clipGain(loc.clip));
      await deck.video.play().catch(() => undefined);
    } else {
      this.wall = { clipId: loc.clip.id, startSec: t, startedAt: performance.now() };
    }
    if (gen !== this.generation || !this.playing) return;
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (): void => {
    if (!this.playing) return;
    this.raf = requestAnimationFrame(this.tick);
    const { project, media } = this.cb.getState();
    const clips = project.clips;

    if (this.wall) {
      const index = clips.findIndex((c) => c.id === this.wall!.clipId);
      if (index < 0) return void this.startAt(this.wall.startSec);
      const t = this.wall.startSec + (performance.now() - this.wall.startedAt) / 1000;
      const end = clipStartTimes(clips)[index] + clips[index].outSec - clips[index].inSec;
      if (t >= end) return void this.advance(index);
      this.cb.onTime(t);
      this.paint(t, clips[index], null, this.placeholderFor(media[clips[index].assetId]));
      return;
    }

    const deck = this.decks[this.active];
    const index = clips.findIndex((c) => c.id === deck.clipId);
    if (index < 0) {
      // The playing clip was removed or changed: restart from the current playhead.
      void this.startAt(this.cb.getState().playheadSec);
      return;
    }
    const clip = clips[index];
    const vt = deck.video.currentTime;

    if (this.cutStartedAt !== null && vt > clip.inSec + 0.001) {
      this.stats.cutGapsMs.push(performance.now() - this.cutStartedAt);
      this.cutStartedAt = null;
    }

    this.applyGain(deck, clip);
    const next = clips[index + 1];
    const standby = this.decks[1 - this.active];
    if (next && standby.clipId !== next.id && shouldPreroll(clip, vt)) {
      standby.clipId = next.id;
      void this.prepareDeck(standby, next, next.inSec).catch(() => {
        standby.clipId = null;
      });
    }

    if (reachedOut(clip, vt, deck.video.ended)) {
      this.advance(index);
      return;
    }
    const t = timelineTimeOf(clips, clip.id, vt);
    if (t === null) return;
    this.cb.onTime(t);
    this.paint(t, clip, deck);
  };

  /** Move from clip `index` to the next one (or stop at the end). */
  private advance(index: number): void {
    const { project, media } = this.cb.getState();
    const clips = project.clips;
    const next = clips[index + 1];
    const current = this.decks[this.active];
    if (!next) {
      current.video.pause();
      this.cb.onTime(timelineDuration(clips));
      this.pause();
      return;
    }
    const standby = this.decks[1 - this.active];
    const runtime = media[next.assetId];
    const standbyReady =
      standby.clipId === next.id &&
      standby.editPath === runtime?.editPath &&
      standby.video.readyState >= HAVE_CURRENT_DATA &&
      Math.abs(standby.video.currentTime - next.inSec) < 0.05;

    if (standbyReady) {
      this.wall = null;
      // Crossfade over 10 ms: fade the outgoing deck out (then pause it) and the incoming deck in.
      if (standby.gain) standby.gain.gain.value = 0;
      this.rampGain(standby, clipGain(next));
      void standby.video.play().catch(() => undefined);
      this.rampGain(current, 0);
      const outgoing = current.video;
      setTimeout(() => {
        if (this.decks[this.active].video !== outgoing) outgoing.pause();
      }, CUT_FADE_SEC * 1000 + 5);
      current.clipId = null;
      this.active = 1 - this.active;
      this.cutStartedAt = performance.now();
      this.paint(clipStartTimes(clips)[index + 1], next, standby);
    } else if (runtime?.status !== "ready") {
      current.video.pause();
      this.wall = { clipId: next.id, startSec: clipStartTimes(clips)[index + 1], startedAt: performance.now() };
    } else {
      // Pre-roll didn't finish in time: fall back to a normal start (short stall).
      void this.startAt(clipStartTimes(clips)[index + 1]);
    }
  }

  /** Redraw after a canvas resize or project change while paused. */
  refresh(): void {
    if (!this.playing) this.requestFrame(this.cb.getState().playheadSec);
  }
}
