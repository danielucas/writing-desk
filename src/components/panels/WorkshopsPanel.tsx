import { FlaskConical } from "lucide-react";
import { openWorkshop } from "@/desk";
import type { Workshop } from "@/lib/backend";
import { cn, when } from "@/lib/utils";
import { useDesk } from "@/store";
import { PanelEmpty } from "./Panel";

export function WorkshopsPanel() {
  const workshops = useDesk((s) => s.workshops);
  const open = workshops.filter((w) => w.status === "open");
  const past = workshops.filter((w) => w.status !== "open");
  return (
    <div className="space-y-2 p-3">
      {open.map((w) => <Card key={w.id} w={w} />)}
      {!open.length && (
        <PanelEmpty icon={<FlaskConical />} title="Nothing in the workshop">
          Select a passage and choose Workshop. You get a copy in its own window, and the piece stays as it is until you merge.
        </PanelEmpty>
      )}
      {past.length > 0 && <h3 className="px-1 pt-5 text-xs font-medium text-ink-3">Finished</h3>}
      {past.map((w) => <Card key={w.id} w={w} />)}
    </div>
  );
}

function Card({ w }: { w: Workshop }) {
  const isOpen = w.status === "open";
  return (
    <button type="button" className={cn("block w-full rounded-xl border border-line bg-raised p-3 text-left hover:border-ink-3/40", !isOpen && "bg-transparent")} onClick={() => void openWorkshop(w.id)}>
      <p className={cn("line-clamp-3 border-l-2 pl-2 text-[13.5px] leading-relaxed", isOpen ? "border-plum" : "border-line text-ink-2")}>{w.excerpt}</p>
      <p className="mt-2 text-xs text-ink-3">{w.status === "merged" ? "Merged" : w.status === "discarded" ? "Discarded" : "Last worked on"} {when(w.updatedAt)}</p>
    </button>
  );
}
