import { installUpdate } from "@/updates";
import { set, useDesk } from "@/store";
import { Button, Dialog } from "./ui";

export function UpdateDialog() {
  const open = useDesk((s) => s.dialog === "update" && !!s.update);
  const update = useDesk((s) => s.update);
  const progress = update?.progress;
  const busy = progress != null;
  return (
    <Dialog open={open} onClose={() => set({ dialog: null })} title={`Writing Desk ${update?.version ?? ""}`} description="A new version is ready. Your writing is saved first, then the app restarts.">
      {update?.notes && (
        <ul className="selectable mt-4 max-h-60 list-disc space-y-1 overflow-y-auto rounded-xl border border-line bg-paper py-3 pr-4 pl-8 text-[13.5px] leading-relaxed">
          {update.notes.split("\n").filter((l) => l.trim()).map((l, i) => <li key={i}>{l.replace(/^[-*]\s+/, "")}</li>)}
        </ul>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={() => set({ dialog: null })}>{busy ? "Hide" : "Later"}</Button>
        <Button variant="primary" disabled={busy} onClick={() => void installUpdate()}>
          {!busy ? "Update and restart" : progress < 1 ? `Downloading ${Math.round(progress * 100)}%` : "Installing…"}
        </Button>
      </div>
    </Dialog>
  );
}
