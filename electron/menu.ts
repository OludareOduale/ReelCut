/**
 * Application menu. Editor commands are sent to the renderer ("menu:command") so the
 * keyboard shortcuts work the same on every platform; text editing roles stay native.
 */
import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from "electron";

export type MenuCommand = "new" | "open" | "save" | "saveAs" | "import" | "export" | "undo" | "redo";

function send(command: MenuCommand) {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  win?.webContents.send("menu:command", command);
}

const item = (label: string, command: MenuCommand, accelerator?: string): MenuItemConstructorOptions => ({
  id: command,
  label,
  accelerator,
  click: () => send(command),
});

export function buildMenu(isDev: boolean): void {
  const isMac = process.platform === "darwin";
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: "appMenu" as const }] : []),
    {
      label: "File",
      submenu: [
        item("New Project", "new", "CmdOrCtrl+N"),
        item("Open…", "open", "CmdOrCtrl+O"),
        { type: "separator" },
        item("Save", "save", "CmdOrCtrl+S"),
        item("Save As…", "saveAs", "CmdOrCtrl+Shift+S"),
        { type: "separator" },
        item("Import Videos…", "import", "CmdOrCtrl+I"),
        item("Export MP4…", "export", "CmdOrCtrl+E"),
        ...(isMac ? [] : [{ type: "separator" as const }, { role: "quit" as const }]),
      ],
    },
    {
      label: "Edit",
      submenu: [
        item("Undo", "undo", "CmdOrCtrl+Z"),
        item("Redo", "redo", isMac ? "Shift+Cmd+Z" : "Ctrl+Y"),
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(isDev || !app.isPackaged ? [{ type: "separator" as const }, { role: "reload" as const }, { role: "toggleDevTools" as const }] : []),
      ],
    },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
