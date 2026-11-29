import { app, BrowserWindow, net, protocol, shell } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Dev server URL, set by scripts/dev.mjs. Unset in production. */
const DEV_URL = process.env.ELECTRON_DEV_URL;
const APP_ORIGIN = "app://reelcut";

// Must run before `app.ready`: lets the static UI use fetch, workers, etc.
protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

/** Map an app:// request path onto a file inside the Next.js static export. */
function resolveStaticPath(outDir: string, urlPath: string): string | null {
  let rel = decodeURIComponent(urlPath);
  if (rel === "/" || rel === "") rel = "/index.html";
  else if (!path.extname(rel)) rel = `${rel}.html`;
  const full = path.normalize(path.join(outDir, rel));
  // Reject path traversal outside the export directory.
  if (full !== outDir && !full.startsWith(outDir + path.sep)) return null;
  return full;
}

function registerAppProtocol(): void {
  const outDir = path.join(app.getAppPath(), "out");
  protocol.handle("app", (request) => {
    const file = resolveStaticPath(outDir, new URL(request.url).pathname);
    if (!file) return new Response("Forbidden", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: "#0b0b0f",
    title: "ReelCut",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.once("ready-to-show", () => win.show());

  // Never navigate away from the app; open external links in the OS browser.
  const allowedOrigin = DEV_URL ? new URL(DEV_URL).origin : APP_ORIGIN;
  win.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== allowedOrigin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });

  void win.loadURL(DEV_URL ?? `${APP_ORIGIN}/`);
}

app.whenReady().then(() => {
  if (!DEV_URL) registerAppProtocol();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
