/** A passage in its own window. It never touches the piece: merging is a request to the main window. */
import type { Editor } from "@tiptap/core";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { GitMerge } from "lucide-react";
import { DiffView } from "@/components/DiffView";
import { FeedbackDialog, Toasts } from "@/components/Overlays";
import { Button, Dialog } from "@/components/ui";
import { Surface, surfaceDo } from "@/editor/Surface";
import { Toolbar } from "@/editor/Toolbar";
import { api, type Workshop } from "@/lib/backend";
import { emit, on, type BusEvents } from "@/lib/bus";
import { onCommand, onQuit } from "@/lib/commands";
import { cn, message, when } from "@/lib/utils";
import { closeWindow, dragWindow } from "@/lib/windows";
import { set, titleOf, toast, useDesk } from "@/store";

export function WorkshopWindow({ id }: { id: string }) {
  const [w, setW] = useState<Workshop | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.workshop(id).then((row) => { setW(row); document.title = `Workshop: ${titleOf(row.documentTitle)}`; }, (e) => setError(message(e)));
  }, [id]);
  if (error) return <p className="p-20 text-center text-ink-2">This workshop couldn't be opened. {error}</p>;
  return (
    <>
      {w && (w.status === "open" ? <Bench w={w} /> : <Finished w={w} />)}
      <FeedbackDialog place="Workshop" />
      <Toasts />
    </>
  );
}

const Title = ({ w }: { w: Workshop }) => (
  <div className="min-w-0 flex-1 truncate pl-19 text-[13px] text-ink-2">
    From <span className="font-serif text-[15px] text-ink">{titleOf(w.documentTitle)}</span>
  </div>
);

function Bench({ w }: { w: Workshop }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [view, setView] = useState<"write" | "compare">("write");
  const [now, setNow] = useState(w.content);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<"discard" | "missing" | { current: string } | null>(null);
  const size = useDesk((s) => s.size.page);
  const live = useRef<{ editor: Editor | null; dirty: boolean; timer?: ReturnType<typeof setTimeout> }>({ editor: null, dirty: false });

  const save = useCallback(async () => {
    const s = live.current;
    clearTimeout(s.timer);
    if (!s.dirty || !s.editor) return;
    s.dirty = false;
    try {
      await api.saveWorkshop(w.id, JSON.stringify(s.editor.getJSON()));
    } catch (e) {
      s.dirty = true;
      toast(`This couldn't be saved: ${message(e)}`, { tone: "error" });
      throw e;
    }
  }, [w.id]);
  const quietly = useCallback(() => void save().catch(() => undefined), [save]);

  const merge = async (force = false) => {
    setAsk(null);
    setBusy(true);
    try {
      await save();
      await emit("workshop:merge", { id: w.id, force });
    } catch { setBusy(false); }
  };

  useEffect(() => {
    const result = ({ id, result, current, message: why }: BusEvents["workshop:merge-result"]) => {
      if (id !== w.id) return;
      setBusy(false);
      if (result === "merged") void closeWindow();
      else if (result === "conflict") setAsk({ current: current! });
      else if (result === "missing") setAsk("missing");
      else toast(`Couldn't merge: ${why}`, { tone: "error" });
    };
    const zoom = (by: number) => set((s) => ({ size: { ...s.size, page: Math.min(44, Math.max(14, s.size.page + by)) } }));
    const off = [
      on("workshop:merge-result", result),
      on("workshop:changed", ({ id }) => { if (id === w.id) void api.workshop(id).then((row) => { if (row.status === "discarded") void closeWindow(); }); }),
      on("app:save", quietly),
      onQuit(async () => { await save().catch(() => undefined); }),
      onCommand((c) => {
        if (c === "footnote") surfaceDo("footnote");
        else if (c === "zoom-in") zoom(1);
        else if (c === "zoom-out") zoom(-1);
        else if (c === "zoom-reset") set((s) => ({ size: { ...s.size, page: 18 } }));
        else if (c === "feedback") set({ feedback: true });
        else if (c === "save-version") void save().then(() => toast("Saved"), () => undefined);
      }),
    ];
    window.addEventListener("blur", quietly);
    window.addEventListener("pagehide", quietly);
    return () => { off.forEach((f) => f()); window.removeEventListener("blur", quietly); window.removeEventListener("pagehide", quietly); };
  }, [w.id, save, quietly]);

  const page = { "--size": `${size}px` } as CSSProperties;
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-13 shrink-0 items-center gap-2 border-b border-line bg-side px-3" onMouseDown={dragWindow}>
        <Title w={w} />
        <div role="tablist" className="flex rounded-lg bg-hover p-0.5">
          {(["write", "compare"] as const).map((v) => (
            <button
              key={v} type="button" role="tab" aria-selected={view === v} className={cn("h-7 rounded-md px-3 text-[13px] font-medium text-ink-2 capitalize", view === v && "bg-picked text-ink shadow-sm")}
              onClick={() => { if (editor) setNow(JSON.stringify(editor.getJSON())); setView(v); }}
            >{v}</button>
          ))}
        </div>
        <Button onClick={() => setAsk("discard")}>Discard</Button>
        <Button variant="primary" disabled={busy} onClick={() => void merge()}><GitMerge /> {busy ? "Merging…" : "Merge into piece"}</Button>
      </header>
      {view === "write" && <Toolbar editor={editor} />}
      <div className={cn("page min-h-0 flex-1 overflow-y-auto", view !== "write" && "hidden")} style={page}>
        <div className="page-column pt-8 pb-[30vh]">
          <Surface
            content={w.content} autoFocus placeholder="Rework the passage here" onReady={(e) => { live.current.editor = e; setEditor(e); }}
            onChange={() => { const s = live.current; s.dirty = true; clearTimeout(s.timer); s.timer = setTimeout(quietly, 300); }}
          />
        </div>
      </div>
      {view === "compare" && (
        <div className="page min-h-0 flex-1 overflow-y-auto" style={page}><div className="page-column pt-8 pb-24"><DiffView before={w.base} after={now} /></div></div>
      )}

      <Dialog open={ask === "discard"} onClose={() => setAsk(null)} title="Discard this workshop?" description="The piece stays exactly as it is. What you wrote here can still be read under Workshops, but not merged.">
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={() => setAsk(null)}>Keep working</Button>
          <Button variant="danger" onClick={() => void save().then(() => emit("workshop:discard", { id: w.id }), () => undefined)}>Discard</Button>
        </div>
      </Dialog>
      <Dialog open={ask === "missing"} onClose={() => setAsk(null)} title="The original passage is gone" description="It was deleted from the piece after you opened this workshop, so there's nowhere to merge to. You can copy the text from here and paste it where you want it.">
        <div className="mt-5 flex justify-end"><Button variant="primary" onClick={() => setAsk(null)}>OK</Button></div>
      </Dialog>
      {ask && typeof ask === "object" && (
        <Dialog open onClose={() => setAsk(null)} className="top-[8vh] max-w-xl" title="The passage changed in the piece" description="It was edited there after you opened this workshop. Merging replaces those edits. Here is what would change:">
          <div className="mt-4 max-h-[46vh] overflow-y-auto rounded-xl border border-line bg-paper p-4 text-[15px]"><DiffView before={ask.current} after={JSON.stringify(editor?.getJSON() ?? {})} /></div>
          <div className="mt-4 flex justify-end gap-2">
            <Button onClick={() => setAsk(null)}>Not yet</Button>
            <Button variant="primary" onClick={() => void merge(true)}>Merge anyway</Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function Finished({ w }: { w: Workshop }) {
  const size = useDesk((s) => s.size.page);
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-13 shrink-0 items-center gap-2 border-b border-line bg-side px-3" onMouseDown={dragWindow}>
        <Title w={w} />
        <span className="pr-2 text-[13px] text-ink-3">{w.status === "merged" ? "Merged" : "Discarded"} {when(w.updatedAt)}</span>
      </header>
      <div className="page min-h-0 flex-1 overflow-y-auto" style={{ "--size": `${size}px` } as CSSProperties}>
        <div className="page-column pt-8 pb-24"><DiffView before={w.base} after={w.content} /></div>
      </div>
    </div>
  );
}
