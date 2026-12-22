import { useEffect, useState } from "react";
import { checkForUpdate, currentVersion, installUpdate, noteLines, releases, type Release } from "@/updates";
import { dayLabel, message, when } from "@/lib/utils";
import { setPref, useDesk } from "@/store";
import { Button } from "../ui";
import { Group, Item, Problem, Toggle } from "./parts";

export function UpdatesPanel() {
  const update = useDesk((s) => s.update);
  const check = useDesk((s) => s.updateCheck);
  const autoUpdate = useDesk((s) => s.prefs.autoUpdate);
  const [version, setVersion] = useState("");
  useEffect(() => void currentVersion().then(setVersion), []);
  const progress = update?.progress;
  return (
    <>
      {check.error && <Problem>{check.error}</Problem>}
      <Group>
        {update ? (
          <Item label={`Writing Desk ${update.version} is ready`} hint={`You have ${version}. Your writing is saved first, then the app restarts.`}>
            <Button variant="primary" disabled={progress != null} onClick={() => void installUpdate()}>
              {progress == null ? "Update and restart" : progress < 1 ? `Downloading ${Math.round(progress * 100)}%` : "Installing…"}
            </Button>
          </Item>
        ) : (
          <Item label={`Writing Desk ${version}`} hint={check.busy ? "Checking…" : check.at ? `You have the latest version. Checked ${when(check.at)}.` : "Not checked since the app opened"}>
            <Button variant="outline" disabled={check.busy} onClick={() => void checkForUpdate()}>Check now</Button>
          </Item>
        )}
        <Toggle label="Check automatically" hint="When the app opens, and every six hours" on={autoUpdate} onChange={(v) => setPref("autoUpdate", v)} />
      </Group>
      <h3 className="mb-1.5 text-xs font-medium text-ink-3">Release notes</h3>
      <Notes key={update?.version} current={version} pending={update} />
    </>
  );
}

function Notes({ current, pending }: { current: string; pending: { version: string; notes: string } | null }) {
  const [list, setList] = useState<Release[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let here = true;
    releases().then((r) => { if (here) setList(r); }, (e) => { if (here) setError(message(e)); });
    return () => { here = false; };
  }, []);
  // The update itself carries its notes, so they show even if GitHub's list doesn't load.
  const missing = pending && !list?.some((r) => r.version === pending.version);
  const all = [...(missing ? [{ version: pending.version, at: 0, notes: noteLines(pending.notes) }] : []), ...(list ?? [])];
  return (
    <>
      {all.map((r) => (
        <article key={r.version} className="selectable mb-4 last:mb-0">
          <h4 className="flex items-baseline gap-2 text-[13.5px]">
            <span className="font-serif text-[17px] font-medium">{r.version}</span>
            {r.at > 0 && <span className="text-[12.5px] text-ink-3">{dayLabel(r.at)}</span>}
            {r.version === current && <span className="text-[12.5px] text-ink-3">Installed</span>}
            {r.version === pending?.version && <span className="text-[12.5px] font-medium text-accent">New</span>}
          </h4>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[13.5px] leading-relaxed text-ink-2 marker:text-ink-3">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </article>
      ))}
      {!list && <p className="text-[13px] text-ink-3">{error ? `${all.length ? "Older notes" : "The notes"} couldn't be loaded from GitHub. ${error}` : "Loading…"}</p>}
      {list && !all.length && <p className="text-[13px] text-ink-3">Nothing has been released yet.</p>}
    </>
  );
}
