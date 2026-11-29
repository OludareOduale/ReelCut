/**
 * `media://` URLs let the sandboxed renderer stream local files that the user imported.
 * The whole absolute path is encoded into a single path segment so Windows drive
 * letters and backslashes survive URL normalisation.
 */
export const MEDIA_SCHEME = "media";
const PREFIX = `${MEDIA_SCHEME}://local/`;

export function mediaUrl(filePath: string): string {
  return PREFIX + encodeURIComponent(filePath);
}

export function pathFromMediaUrl(url: string): string | null {
  if (!url.startsWith(PREFIX)) return null;
  const encoded = url.slice(PREFIX.length).split(/[?#]/)[0];
  if (!encoded) return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

/** MIME type used when serving a local media file. */
export function mediaContentType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".mp4") || lower.endsWith(".m4v") || lower.endsWith(".mov")) return "video/mp4";
  if (lower.endsWith(".mkv")) return "video/x-matroska";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".f32")) return "application/octet-stream";
  return "application/octet-stream";
}
