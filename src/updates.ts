/** New versions, published as GitHub releases by scripts/release.sh. */
import type { Update } from "@tauri-apps/plugin-updater";
import { restartAfter } from "@/desk";
import { isTauri } from "@/lib/env";
import { message } from "@/lib/utils";
import { get, set, toast } from "@/store";

const REPO = "danielucas/writing-desk";

/** Holds the download address and signature, so it can't live in the store. */
let found: Update | null = null;

export async function currentVersion(): Promise<string> {
  return isTauri ? (await import("@tauri-apps/api/app")).getVersion() : "0.0.0";
}

async function look(): Promise<void> {
  if (!isTauri || get().update?.progress != null) return;
  const { check } = await import("@tauri-apps/plugin-updater");
  const next = await check();
  if (next?.version !== found?.version) notes = null;
  found = next;
  set({
    update: found && { version: found.version, notes: found.body ?? "", progress: null },
    updateCheck: { busy: false, at: Date.now(), error: null },
  });
}

/** Asked for, so it opens where the answer is shown. */
export async function checkForUpdate(): Promise<void> {
  if (get().updateCheck.busy) return;
  set((s) => ({ settings: "updates", updateCheck: { ...s.updateCheck, busy: true, error: null } }));
  try { await look(); }
  catch (e) { set((s) => ({ updateCheck: { ...s.updateCheck, error: `Couldn't check for updates: ${message(e)}` } })); }
  finally { set((s) => ({ updateCheck: { ...s.updateCheck, busy: false } })); }
}

/** At launch and a few times a day after, since the app can stay open for weeks. Quiet when offline. */
export function watchForUpdates(): () => void {
  if (!isTauri) return () => undefined;
  let offered = "";
  const quietly = async () => {
    if (!get().prefs.autoUpdate) return;
    await look().catch(() => undefined);
    if (!found || found.version === offered) return;
    offered = found.version;
    // Never over someone's writing: in focus mode the sidebar row can wait.
    if (!get().focus) toast(`Writing Desk ${found.version} is ready`, { action: { label: "See what's new", run: () => set({ settings: "updates" }) } });
  };
  const first = setTimeout(() => void quietly(), 4000);
  const every = setInterval(() => void quietly(), 6 * 60 * 60 * 1000);
  return () => { clearTimeout(first); clearInterval(every); };
}

export interface Release { version: string; at: number; notes: string[] }

export const noteLines = (text: string) => text.split("\n").map((l) => l.replace(/^\s*[-*]\s+/, "").trim()).filter(Boolean);

let notes: Promise<Release[]> | null = null;
/** What each version changed, newest first. Asked for once per launch, unless it fails. */
export function releases(): Promise<Release[]> {
  notes ??= (async () => {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`);
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    const all = (await res.json()) as { tag_name: string; published_at: string; body: string | null; draft: boolean }[];
    return all.filter((r) => !r.draft).map((r) => ({ version: r.tag_name.replace(/^v/, ""), at: Date.parse(r.published_at), notes: noteLines(r.body ?? "") }));
  })();
  notes.catch(() => { notes = null; });
  return notes;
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
