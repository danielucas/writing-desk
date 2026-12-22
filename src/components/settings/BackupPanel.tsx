import { useState } from "react";
import { backUpNow, pickBackupFolder, restoreBackup, snapshotDate, turnOffBackup } from "@/backup";
import { api } from "@/lib/backend";
import { dayLabel, message, when } from "@/lib/utils";
import { useDesk } from "@/store";
import { Button } from "../ui";
import { Group, Item, Problem } from "./parts";

const hour = new Intl.DateTimeFormat(undefined, { hour: "numeric" });
const label = (name: string) => { const d = snapshotDate(name); return `${dayLabel(d.getTime())}, ${hour.format(d)}`; };

export function BackupPanel() {
  const status = useDesk((s) => s.backup);
  const [busy, setBusy] = useState(false);
  const during = (work: () => Promise<void>) => () => { setBusy(true); void work().finally(() => setBusy(false)); };
  const folder = status?.folder;
  return (
    <>
      {status?.error && <Problem>{status.error}</Problem>}
      <p className="mb-4 text-[13.5px] leading-relaxed text-ink-2">
        Your library lives on this Mac. Pick a folder that syncs, such as one in Dropbox, and a full copy is kept there as you write, along with each piece as a Markdown file you can read anywhere.
      </p>
      {folder ? (
        <>
          <Group>
            <Item label="Last backed up" hint={busy ? "Backing up…" : status.lastAt ? when(status.lastAt) : "Not yet"}>
              <Button variant="primary" disabled={busy} onClick={during(backUpNow)}>Back up now</Button>
            </Item>
            <div className="py-2.5 text-[13.5px]">
              Folder
              <p className="selectable mt-0.5 text-[12.5px] leading-snug break-words text-ink-3">{folder.replace(/^\/Users\/[^/]+/, "~")}</p>
              <div className="mt-1.5 -ml-3 flex gap-1">
                <Button onClick={() => void api.showBackup()}>Show in Finder</Button>
                <Button disabled={busy} onClick={during(pickBackupFolder)}>Change…</Button>
                <Button disabled={busy} onClick={during(turnOffBackup)}>Turn off</Button>
              </div>
            </div>
          </Group>
          <Restore key={folder} />
        </>
      ) : <Button variant="primary" disabled={busy || !status} onClick={during(pickBackupFolder)}>{busy ? "Backing up…" : "Choose a folder…"}</Button>}
    </>
  );
}

function Restore() {
  const [shots, setShots] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  return (
    <>
      {error && <Problem>{error}</Problem>}
      <Group title="Go back to an earlier copy">
        {!shots ? (
          <Item label="Restore your whole library" hint="What you have now is kept on this Mac first">
            <Button variant="outline" onClick={() => void api.snapshots().then(setShots, (e) => setError(message(e)))}>Show backups</Button>
          </Item>
        ) : shots.length ? shots.map((name) => (
          <div key={name} className="flex items-center justify-between py-1.5 text-[13.5px]">
            {label(name)}
            <Button className="-mr-2 h-7" aria-label={`Restore ${label(name)}`} onClick={() => restoreBackup(name, label(name))}>Restore…</Button>
          </div>
        )) : <p className="py-3 text-[13px] text-ink-3">There are no backups in that folder yet.</p>}
      </Group>
    </>
  );
}
