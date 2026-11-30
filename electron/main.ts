import { app, BrowserWindow, ipcMain, shell } from "electron";
import path from "node:path";
import { registerExportIpc } from "./export";
import { registerIpc } from "./ipc";
import { buildMenu } from "./menu";
import { registerProjectIpc } from "./project";
import { handleAppProtocol, handleMediaProtocol, registerSchemes } from "./protocols";

/** Dev server URL, set by scripts/dev.mjs. Unset in production. */
const DEV_URL = process.env.ELECTRON_DEV_URL;
const APP_ORIGIN = "app://reelcut";

registerSchemes();

/** Windows whose renderer reports unsaved changes. */
const dirtyWindows = new Set<number>();
const closeHandlers = new Map<number, () => void>();
/**
 * True while the app is quitting (Cmd+Q, menu Quit). A window with unsaved changes cancels
 * the quit to ask first; once it closes, the quit must be resumed — on macOS closing the
 * last window doesn't quit the app by itself.
 */
let quitting = false;
app.on("before-quit", () => {
  quitting = true;
});
ipcMain.on("app:setDirty", (e, dirty: boolean) => {
  if (dirty) dirtyWindows.add(e.sender.id);
  else dirtyWindows.delete(e.sender.id);
});
ipcMain.on("app:closeNow", (e) => closeHandlers.get(e.sender.id)?.());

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

  // Closing with unsaved changes: let the renderer ask (it may need to save first).
  let closeConfirmed = false;
  let resumeQuit = false;
  win.on("close", (event) => {
    if (closeConfirmed || !dirtyWindows.has(win.webContents.id)) return;
    event.preventDefault();
    // Preventing the close also cancels an in-progress quit; remember it so it can resume
    // after "Save"/"Don't Save". "Cancel" never calls closeNow, so the app keeps running.
    resumeQuit = quitting;
    quitting = false;
    win.webContents.send("app:closeRequested");
  });
  const id = win.webContents.id;
  win.on("closed", () => dirtyWindows.delete(id));
  closeHandlers.set(id, () => {
    closeConfirmed = true;
    win.close();
    if (resumeQuit) app.quit();
  });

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
  registerProjectIpc();
  registerExportIpc();
  buildMenu(Boolean(DEV_URL));
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
