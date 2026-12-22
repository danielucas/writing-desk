import { useState } from "react";
import { Bug, Lightbulb, X } from "lucide-react";
import { api, type FeedbackKind } from "@/lib/backend";
import { cn, message } from "@/lib/utils";
import { openExternal } from "@/lib/windows";
import { dismissToast, set, toast, useDesk } from "@/store";
import { Button, Dialog, field } from "./ui";

export function Toasts() {
  const toasts = useDesk((s) => s.toasts);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2">
      {toasts.map((t) => (
        <div key={t.id} className={cn("rise pointer-events-auto flex max-w-lg items-center gap-3 rounded-xl bg-ink py-2 pr-2 pl-4 text-[13px] text-paper shadow-float", t.tone === "error" && "bg-danger")}>
          <span className="selectable py-0.5">{t.text}</span>
          {t.action && <button type="button" className="rounded-md px-2 py-0.5 font-semibold hover:bg-paper/15" onClick={() => { t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>}
          <button type="button" aria-label="Dismiss" className="rounded-md p-1 opacity-60 hover:opacity-100" onClick={() => dismissToast(t.id)}><X className="size-3.5" /></button>
        </div>
      ))}
    </div>
  );
}

export function ConfirmDialog() {
  const confirm = useDesk((s) => s.confirm);
  const close = () => set({ confirm: null });
  return (
    <Dialog open={!!confirm} onClose={close} title={confirm?.title ?? ""} description={confirm?.body}>
      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={close}>Cancel</Button>
        <Button variant="danger" onClick={() => { confirm?.run(); close(); }}>{confirm?.action}</Button>
      </div>
    </Dialog>
  );
}

const KINDS: { kind: FeedbackKind; label: string; icon: typeof Bug; title: string; details: string }[] = [
  { kind: "bug", label: "Bug", icon: Bug, title: "What went wrong?", details: "What you did, and what you expected instead" },
  { kind: "feature", label: "Idea", icon: Lightbulb, title: "What would help?", details: "Why it matters, or how it might work" },
];

/** What's typed survives closing the dialog and any failure to send. */
export function FeedbackDialog({ place }: { place: string }) {
  const open = useDesk((s) => s.feedback);
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const copy = KINDS.find((k) => k.kind === kind)!;
  const close = () => { set({ feedback: false }); setState({}); };
  const send = async () => {
    if (!title.trim() || state.busy) return;
    setState({ busy: true });
    try {
      const url = await api.fileFeedback({ kind, title, details, place });
      setTitle(""); setDetails(""); close();
      toast(`${copy.label} logged on GitHub`, { action: { label: "View", run: () => void openExternal(url) } });
    } catch (e) { setState({ error: message(e) }); }
  };
  return (
    <Dialog open={open} onClose={close} title="Log a bug or idea">
      <form
        className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); void send(); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } }}
      >
        <div role="radiogroup" aria-label="Kind" className="flex gap-1 rounded-xl bg-hover p-1">
          {KINDS.map(({ kind: k, label, icon: Icon }) => (
            <button
              key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
              className={cn("flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-ink-2", kind === k && "bg-raised text-ink shadow-sm")}
            >
              <Icon className="size-4 stroke-[1.75]" /> {label}
            </button>
          ))}
        </div>
        <input autoFocus aria-label={copy.title} placeholder={copy.title} className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea aria-label="Details" placeholder={`${copy.details} (optional)`} rows={4} className={cn(field, "resize-none")} value={details} onChange={(e) => setDetails(e.target.value)} />
        {state.error && <p role="alert" className="selectable text-[13px] text-danger">Not logged: {state.error}</p>}
        <div className="flex items-center justify-between">
          <span className="text-xs text-ink-3">Posts publicly on GitHub. Your writing isn't included.</span>
          <Button type="submit" variant="primary" disabled={!title.trim() || state.busy}>{state.busy ? "Logging…" : "Log it"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
