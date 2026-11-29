import { contextBridge } from "electron";

/**
 * The only bridge between the sandboxed renderer and Node/Electron.
 * Keep this surface small and typed; see src/types/reelcut-api.d.ts.
 */
const api = {
  platform: process.platform,
};

contextBridge.exposeInMainWorld("reelcut", api);

export type ReelcutApi = typeof api;
