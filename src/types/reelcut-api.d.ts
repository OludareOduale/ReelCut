/** API exposed by electron/preload.ts. Undefined when the UI runs in a plain browser (`npm run dev`). */
interface ReelcutApi {
  platform: string;
}

interface Window {
  reelcut?: ReelcutApi;
}
