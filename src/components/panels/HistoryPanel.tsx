import { History, Pencil } from "lucide-react";
import { useEffect, useState } from "react";
import { labelVersion, loadVersions, previewVersion } from "@/desk";
import type { VersionMeta } from "@/lib/backend";
import { clock, cn, dayLabel, plural } from "@/lib/utils";
import { useDesk } from "@/store";
import { IconButton } from "../ui";
import { PanelEmpty } from "./Panel";

const KIND: Record<VersionMeta["kind"], string> = {
  auto: "", manual: "Saved by you", "before-restore": "Before a restore", "before-merge": "Before a merge",
};

export function HistoryPanel() {
  const { versions, preview, doc } = useDesk();
  useEffect(() => { void loadVersions(); }, [doc?.id]);
  if (!versions.length) {
    return <PanelEmpty icon={<History />} title="No versions yet">One is kept every ten minutes as you write, and whenever you leave the piece. Press ⌘S to keep one now.</PanelEmpty>;
  }
  const days = Map.groupBy(versions, (v) => dayLabel(v.createdAt));
  return (
    <div className="p-3">
      {[...days].map(([day, list]) => (
        <section key={day} className="mb-4">
          <h3 className="px-2 pb-1 text-xs font-medium text-ink-3">{day}</h3>
          {list.map((v) => <VersionRow key={v.id} v={v} on={preview?.meta.id === v.id} />)}
        </section>
      ))}
    </div>
  );
}

function VersionRow({ v, on }: { v: VersionMeta; on: boolean }) {
  const [name, setName] = useState<string | null>(null);
  const save = () => { if (name !== null && name.trim() !== (v.label ?? "")) void labelVersion(v.id, name); setName(null); };
  return (
    <div className={cn("group relative rounded-lg hover:bg-hover", on && "bg-accent-soft hover:bg-accent-soft")}>
      {name === null ? (
        <button type="button" aria-pressed={on} className="block w-full rounded-lg px-2 py-1.5 pr-10 text-left" onClick={() => void previewVersion(v.id)}>
          <span className={cn("block text-[13.5px]", v.label && "font-medium")}>{v.label ?? clock(v.createdAt)}</span>
          <span className="text-xs text-ink-3">{[v.label && clock(v.createdAt), KIND[v.kind], plural(v.wordCount, "word")].filter(Boolean).join(", ")}</span>
        </button>
      ) : (
        <input
          autoFocus aria-label="Version name" placeholder="Name this version" value={name} onChange={(e) => setName(e.target.value)} onBlur={save}
          className="w-full rounded-lg bg-raised px-2 py-2.5 text-[13.5px] ring-1 ring-accent outline-none"
          onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") { e.stopPropagation(); setName(null); } }}
        />
      )}
      {name === null && (
        <IconButton label={v.label ? "Rename" : "Name this version"} className="absolute top-1.5 right-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setName(v.label ?? "")}><Pencil className="size-3.5!" /></IconButton>
      )}
    </div>
  );
}
