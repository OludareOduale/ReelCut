/** Pure helpers for the recent-projects list and project file naming. */

export const MAX_RECENTS = 10;
export const PROJECT_EXTENSION = ".reelcut";
export const AUTOSAVE_SUFFIX = ".autosave";

export interface RecentProject {
  path: string;
  name: string;
  openedAt: number;
}

/** Put `path` at the top of the list, without duplicates, keeping at most MAX_RECENTS. */
export function addRecent(list: readonly RecentProject[], entry: RecentProject): RecentProject[] {
  return [entry, ...list.filter((r) => r.path !== entry.path)].slice(0, MAX_RECENTS);
}

export function removeRecent(list: readonly RecentProject[], path: string): RecentProject[] {
  return list.filter((r) => r.path !== path);
}

/** Validate a parsed recents file, dropping malformed entries. */
export function parseRecents(json: unknown): RecentProject[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter(
      (r): r is RecentProject =>
        !!r && typeof r.path === "string" && typeof r.name === "string" && typeof r.openedAt === "number",
    )
    .slice(0, MAX_RECENTS);
}

/** Project name from a file path: "/a/Sunday Sermon.reelcut" -> "Sunday Sermon". */
export function projectNameFromPath(filePath: string): string {
  const base = filePath.split(/[\\/]/).pop() ?? filePath;
  return base.toLowerCase().endsWith(PROJECT_EXTENSION) ? base.slice(0, -PROJECT_EXTENSION.length) : base;
}

/** Ensure a chosen save path ends with .reelcut. */
export function withProjectExtension(filePath: string): string {
  return filePath.toLowerCase().endsWith(PROJECT_EXTENSION) ? filePath : filePath + PROJECT_EXTENSION;
}

/** A file-system-safe default file name for a project. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").trim();
  return cleaned || "Untitled project";
}
