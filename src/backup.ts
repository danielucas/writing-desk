/** Choosing, running and restoring backups. The work itself is in src-tauri/src/backup.rs. */
import { loadLibrary, restartAfter } from "@/desk";
import { api, type BackupStatus } from "@/lib/backend";
import { isTauri } from "@/lib/env";
import { message } from "@/lib/utils";
import { get, set, toast } from "@/store";

const refresh = async () => set({ backup: await api.backupStatus() });

/** Follows the automatic backups, and says so once when they stop working. */
export function watchBackup(): () => void {
  void refresh();
  if (!isTauri) return () => undefined;
  const off = import("@tauri-apps/api/event").then(({ listen }) => listen<BackupStatus>("backup:status", ({ payload }) => {
    if (payload.error && !get().backup?.error) {
      toast("Your writing isn't being backed up", { tone: "error", action: { label: "See why", run: () => set({ dialog: "backup" }) } });
    }
    set({ backup: payload });
  }));
  return () => void off.then((f) => f());
}

export async function pickBackupFolder(): Promise<void> {
  if (!isTauri) { await api.chooseBackup("/Users/me/Dropbox/Writing Desk Backup"); return refresh(); }
  const { open } = await import("@tauri-apps/plugin-dialog");
  const { homeDir, join } = await import("@tauri-apps/api/path");
  const folder = await open({
    directory: true, canCreateDirectories: true, title: "Choose where to keep backups",
    defaultPath: get().backup?.folder ?? (await join(await homeDir(), "Library/CloudStorage")),
  });
  // Any failure is in the status, where the dialog shows it.
  if (folder) await api.chooseBackup(folder).catch(() => undefined);
  await refresh();
}

export async function backUpNow(): Promise<void> {
  await api.backupNow().catch(() => undefined);
  await refresh();
}

export async function turnOffBackup(): Promise<void> {
  await api.chooseBackup(null);
  await refresh();
}

/** `2026-12-22 07h.sqlite.gz` → when it was taken, to the hour. */
export function snapshotDate(name: string): Date {
  const [y, m, d, h] = name.match(/\d+/g)!.map(Number);
  return new Date(y, m - 1, d, h);
}

export function restoreBackup(name: string, label: string): void {
  set({
    dialog: null,
    confirm: {
      title: `Go back to ${label}?`,
      body: "Everything in your library is replaced with that backup, and the app restarts. A copy of the library as it is now is kept on this Mac first.",
      action: "Restore",
      run: () => void restartAfter(() => api.restoreSnapshot(name)).catch(async (e) => {
        toast(`Nothing was restored: ${message(e)}`, { tone: "error" });
        await loadLibrary();
      }),
    },
  });
}
