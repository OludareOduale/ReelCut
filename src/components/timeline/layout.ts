/** Vertical layout of the timeline (CSS px). */
export const RULER_H = 24;
export const TRACK_GAP = 6;
export const THUMB_H = 48;
export const WAVE_H = 28;
export const VIDEO_TOP = RULER_H + TRACK_GAP;
export const VIDEO_H = THUMB_H + WAVE_H;
export const TEXT_TOP = VIDEO_TOP + VIDEO_H + TRACK_GAP;
export const TEXT_H = 28;
export const TIMELINE_H = TEXT_TOP + TEXT_H + TRACK_GAP;
/** Empty space after the last clip so it can be scrolled into the middle. */
export const END_PADDING_PX = 240;
