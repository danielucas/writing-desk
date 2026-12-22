/** New versions, published as GitHub releases by scripts/release.sh. */
import type { Update } from "@tauri-apps/plugin-updater";
import { restartAfter } from "@/desk";
import { isTauri } from "@/lib/env";
import { message } from "@/lib/utils";
import { get, set, toast } from "@/store";

/** Holds the download address and signature, so it can't live in the store. */
let found: Update | null = null;

async function look(): Promise<boolean> {
  if (!isTauri || get().update?.progress != null) return !!found;
  const { check } = await import("@tauri-apps/plugin-updater");
  found = await check();
  set({ update: found && { version: found.version, notes: found.body ?? "", progress: null } });
  return !!found;
}

/** From the menu, so it always answers. */
export async function checkForUpdate(): Promise<void> {
  try {
    if (await look()) return set({ dialog: "update" });
    const version = isTauri ? await (await import("@tauri-apps/api/app")).getVersion() : "in development";
    toast(`You have the latest version (${version})`);
  } catch (e) { toast(`Couldn't check for updates: ${message(e)}`, { tone: "error" }); }
}

/** At launch and a few times a day after, since the app can stay open for weeks. Quiet when offline. */
export function watchForUpdates(): () => void {
  if (!isTauri) return () => undefined;
  let offered = "";
  const quietly = async () => {
    if (!(await look().catch(() => false)) || !found || found.version === offered) return;
    offered = found.version;
    // Never over someone's writing: in focus mode the sidebar row can wait.
    if (!get().focus) toast(`Writing Desk ${found.version} is ready`, { action: { label: "See what's new", run: () => set({ dialog: "update" }) } });
  };
  const first = setTimeout(() => void quietly(), 4000);
  const every = setInterval(() => void quietly(), 6 * 60 * 60 * 1000);
  return () => { clearTimeout(first); clearInterval(every); };
}

export async function installUpdate(): Promise<void> {
  const update = found;
  if (!update || get().update?.progress != null) return;
  const progress = (p: number | null) => set((s) => ({ update: s.update && { ...s.update, progress: p } }));
  progress(0);
  try {
    let size = 0, done = 0;
    await update.download((e) => {
      if (e.event === "Started") size = e.data.contentLength ?? 0;
      else if (e.event === "Progress" && size) progress(Math.min(1, (done += e.data.chunkLength) / size));
    });
    // The signature has been checked by now. Nothing is replaced until everything is saved.
    if (!(await restartAfter(() => update.install()))) progress(null);
  } catch (e) {
    progress(null);
    toast(`The update didn't install: ${message(e)}`, { tone: "error" });
  }
}
