import { net, protocol } from "electron";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { parseRange } from "../src/core/http-range";
import { MEDIA_SCHEME, mediaContentType, pathFromMediaUrl } from "../src/core/media-url";

/** Must be called before `app.ready`. */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
    {
      scheme: MEDIA_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
    },
  ]);
}

/** Map an app:// request path onto a file inside the Next.js static export. */
function resolveStaticPath(outDir: string, urlPath: string): string | null {
  let rel = decodeURIComponent(urlPath);
  if (rel === "/" || rel === "") rel = "/index.html";
  else if (!path.extname(rel)) rel = `${rel}.html`;
  const full = path.normalize(path.join(outDir, rel));
  if (full !== outDir && !full.startsWith(outDir + path.sep)) return null; // path traversal
  return full;
}

export function handleAppProtocol(outDir: string): void {
  protocol.handle("app", (request) => {
    const file = resolveStaticPath(outDir, new URL(request.url).pathname);
    if (!file) return new Response("Forbidden", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

/**
 * Files the renderer may stream via media://. Only paths the user imported
 * (and cache files derived from them) are added.
 */
export const allowedMediaPaths = new Set<string>();

/** Serves local media with HTTP Range support so <video> can seek. */
export function handleMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    const filePath = pathFromMediaUrl(request.url);
    if (!filePath || !allowedMediaPaths.has(filePath)) return new Response("Forbidden", { status: 403 });

    let size: number;
    try {
      size = (await fs.stat(filePath)).size;
    } catch {
      return new Response("Not found", { status: 404 });
    }
    const headers = new Headers({
      "Content-Type": mediaContentType(filePath),
      "Accept-Ranges": "bytes",
      // The UI origin (app:// or the dev server) differs from media://; allow canvas use.
      "Access-Control-Allow-Origin": "*",
    });
    const range = parseRange(request.headers.get("range"), size);
    if (range === "unsatisfiable") {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? size - 1;
    headers.set("Content-Length", String(end - start + 1));
    if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    const body = size === 0 ? null : (Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream);
    return new Response(body, { status: range ? 206 : 200, headers });
  });
}
