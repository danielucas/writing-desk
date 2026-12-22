import { useState } from "react";
import { backUpNow, pickBackupFolder, restoreBackup, snapshotDate, turnOffBackup } from "@/backup";
import { api } from "@/lib/backend";
import { dayLabel, message, when } from "@/lib/utils";
import { set, useDesk } from "@/store";
import { Button, Dialog } from "./ui";

const hour = new Intl.DateTimeFormat(undefined, { hour: "numeric" });
const label = (name: string) => { const d = snapshotDate(name); return `${dayLabel(d.getTime())}, ${hour.format(d)}`; };

export function BackupDialog() {
  const open = useDesk((s) => s.dialog === "backup");
  const status = useDesk((s) => s.backup);
  const [busy, setBusy] = useState(false);

  const during = (work: () => Promise<void>) => () => { setBusy(true); void work().finally(() => setBusy(false)); };
  const folder = status?.folder;
  return (
    <Dialog
      open={open} onClose={() => set({ dialog: null })} title="Backup"
      description="Your library lives on this Mac. Pick a folder that syncs, such as one in Dropbox, and a full copy is kept there as you write, along with each piece as a Markdown file you can read anywhere."
    >
      {status?.error && <p role="alert" className="selectable mt-4 rounded-lg bg-hover px-3 py-2 text-[13px] text-danger">{status.error}</p>}
      {folder ? (
        <>
          <dl className="mt-4 space-y-2 rounded-xl border border-line bg-paper px-3 py-2.5 text-[13px]">
            <div>
              <dt className="text-xs text-ink-3">Folder</dt>
              <dd className="selectable break-words">{folder.replace(/^\/Users\/[^/]+/, "~")}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Last backed up</dt>
              <dd>{busy ? "Backing up…" : status.lastAt ? when(status.lastAt) : "Not yet"}</dd>
            </div>
          </dl>
          <div className="mt-3 flex flex-wrap gap-1">
            <Button variant="primary" disabled={busy} onClick={during(backUpNow)}>Back up now</Button>
            <Button onClick={() => void api.showBackup()}>Show in Finder</Button>
            <Button disabled={busy} onClick={during(pickBackupFolder)}>Change…</Button>
            <Button disabled={busy} onClick={during(turnOffBackup)}>Turn off</Button>
          </div>
          <Restore key={folder} />
        </>
      ) : (
        <div className="mt-5 flex justify-end">
          <Button variant="primary" disabled={busy || !status} onClick={during(pickBackupFolder)}>{busy ? "Backing up…" : "Choose a folder…"}</Button>
        </div>
      )}
    </Dialog>
  );
}

function Restore() {
  const [shots, setShots] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  return (
    <div className="mt-4 border-t border-line pt-3">
      {error && <p role="alert" className="selectable text-[13px] text-danger">{error}</p>}
      {!shots ? (
        <Button className="-ml-3" onClick={() => void api.snapshots().then(setShots, (e) => setError(message(e)))}>Restore from a backup…</Button>
      ) : shots.length ? (
        <ul aria-label="Backups" className="-mx-1 max-h-56 overflow-y-auto text-[13px]">
          {shots.map((name) => (
            <li key={name} className="flex items-center justify-between rounded-lg py-0.5 pr-1 pl-2 hover:bg-hover">
              {label(name)}
              <Button className="h-7" aria-label={`Restore ${label(name)}`} onClick={() => restoreBackup(name, label(name))}>Restore…</Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-[13px] text-ink-3">There are no backups in that folder yet.</p>}
    </div>
  );
}
