import { app, BrowserWindow, shell } from "electron";
import path from "node:path";
import { registerIpc } from "./ipc";
import { handleAppProtocol, handleMediaProtocol, registerSchemes } from "./protocols";

/** Dev server URL, set by scripts/dev.mjs. Unset in production. */
const DEV_URL = process.env.ELECTRON_DEV_URL;
const APP_ORIGIN = "app://reelcut";

registerSchemes();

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
  // app.getAppPath() is the project root in dev and the app.asar root when packaged.
  if (!DEV_URL) handleAppProtocol(path.join(app.getAppPath(), "out"));
  handleMediaProtocol();
  registerIpc();
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
