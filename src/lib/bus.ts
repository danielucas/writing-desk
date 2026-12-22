/** Messages between the main window and workshop windows. */
import { isTauri } from "./env";

export interface BusEvents {
  /** Workshop → main: put this passage back into its piece. */
  "workshop:merge": { id: string; force: boolean };
  /** Main → workshop: how that went. `current` is the passage as it now stands in the piece. */
  "workshop:merge-result": { id: string; result: "merged" | "conflict" | "missing" | "error"; current?: string; message?: string };
  /** Workshop → main: throw the workshop away and release the passage. */
  "workshop:discard": { id: string };
  /** Either way: this workshop's row changed. */
  "workshop:changed": { id: string };
  /** Main → workshops: save now, the app is about to restart. */
  "app:save": null;
  /** Any window → the others: a preference changed. */
  "prefs:changed": { from: string; changed: object };
}

const channel = isTauri ? null : new BroadcastChannel("writing-desk");

export async function emit<K extends keyof BusEvents>(name: K, payload: BusEvents[K]): Promise<void> {
  if (channel) channel.postMessage({ name, payload });
  else await (await import("@tauri-apps/api/event")).emit(name, payload);
}

export function on<K extends keyof BusEvents>(name: K, fn: (payload: BusEvents[K]) => void): () => void {
  if (channel) {
    const handler = (e: MessageEvent) => { if (e.data.name === name) fn(e.data.payload); };
    channel.addEventListener("message", handler);
    return () => channel.removeEventListener("message", handler);
  }
  const off = import("@tauri-apps/api/event").then(({ listen }) => listen<BusEvents[K]>(name, (e) => fn(e.payload)));
  return () => void off.then((f) => f());
}
