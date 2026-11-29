/** Random unique id for clips, assets and overlays. */
export function createId(): string {
  return globalThis.crypto.randomUUID();
}
