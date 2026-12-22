import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import { FlaskConical, History, Maximize, MessageSquareText, Minus, MoreHorizontal, PanelLeft, Plus, Shrink, SunDim, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { closeDocument, getEditor, restoreVersion, setEditor, setFocus, setTitle, showScope, startComment, startWorkshop, touch, zoom } from "@/desk";
import { focusText } from "@/editor/focus";
import { Surface } from "@/editor/Surface";
import { Toolbar } from "@/editor/Toolbar";
import { useTypewriter } from "@/editor/useTypewriter";
import { countWords } from "@/lib/text";
import { clock, cn, dayLabel, plural } from "@/lib/utils";
import { dragWindow, toggleFullscreen } from "@/lib/windows";
import { set, titleOf, useDesk, type Panel } from "@/store";
import { DiffView } from "./DiffView";
import { CommentsPanel } from "./panels/CommentsPanel";
import { HistoryPanel } from "./panels/HistoryPanel";
import { WorkshopsPanel } from "./panels/WorkshopsPanel";
import { PieceMenuItems, TagRow } from "./pieces";
import { ReadOnly } from "./ReadOnly";
import { Button, IconButton, Menu, MenuContent, MenuTrigger } from "./ui";

export function DocumentView() {
  const { doc, focus, size, panel, preview, prefs } = useDesk();
  const [editor, setLocal] = useState<Editor | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const px = focus ? size.focus : size.page;
  const centered = focus && prefs.centerLine;
  useTypewriter(editor, scroller, centered, px);
  const meta = useDesk((s) => s.library.documents.find((d) => d.id === s.doc?.id));
  if (!doc) return null;

  return (
    <main className="relative flex min-w-0 flex-1 flex-col">
      {!focus && <Header editor={editor} />}
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col">
          {!focus && !preview && <Toolbar editor={editor} />}
          {preview && <VersionPreview />}
          <div
            ref={scroller} style={{ "--size": `${px}px`, overflowAnchor: "none" } as CSSProperties}
            className={cn("page min-h-0 flex-1 overflow-y-auto", preview && "hidden")}
          >
            {/* In focus mode half a window of space above and below lets even the first and last lines sit in the middle. */}
            <div className={cn("page-column", centered ? "pt-[38vh] pb-[55vh]" : focus ? "pt-[16vh] pb-[40vh]" : "pt-10 pb-[40vh]")}>
              <textarea
                key={doc.id} aria-label="Title" placeholder="Untitled" rows={1} spellCheck={prefs.spelling} className="page-title" value={doc.title} autoFocus={!doc.title && !meta?.wordCount}
                onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
                onKeyDown={(e) => { if ((e.key === "Enter" && !e.nativeEvent.isComposing) || e.key === "ArrowDown") { e.preventDefault(); focusText(editor, "start"); } }}
              />
              {!focus && meta && <div className="mt-4 h-6"><TagRow doc={meta} /></div>}
              <div className="mt-[1.6em]">
                <Surface
                  key={doc.id} content={doc.content} placeholder="Start writing" holdScroll={centered}
                  onReady={(e) => { setLocal(e); setEditor(e); }} onChange={touch} onComment={startComment} onWorkshop={() => void startWorkshop()}
                  onAnchorClick={({ comment, workshop }) => {
                    const s = useDesk.getState();
                    if (comment && s.comments.some((c) => c.id === comment && !c.resolvedAt)) set({ panel: "comments", activeComment: comment });
                    else if (workshop && s.workshops.some((w) => w.id === workshop && w.status === "open")) set({ panel: "workshops" });
                  }}
                />
              </div>
            </div>
          </div>
          {focus && editor && <FocusBar editor={editor} px={px} />}
        </div>
        {panel && <SidePanel panel={panel} />}
      </div>
    </main>
  );
}

const PANELS: Record<Panel, { label: string; icon: typeof History }> = {
  comments: { label: "Comments", icon: MessageSquareText },
  workshops: { label: "Workshops", icon: FlaskConical },
  history: { label: "History", icon: History },
};

const closePanel = () => set({ panel: null, preview: null, activeComment: null });

function Header({ editor }: { editor: Editor | null }) {
  const { prefs, sidebar, panel, save, scope, library, comments, workshops, doc } = useDesk();
  const meta = library.documents.find((d) => d.id === doc?.id);
  const folder = library.folders.find((f) => f.id === meta?.folderId);
  const counts: Record<Panel, number> = {
    comments: comments.filter((c) => !c.parentId && !c.resolvedAt).length, workshops: workshops.filter((w) => w.status === "open").length, history: 0,
  };
  return (
    <header className={cn("flex h-13 shrink-0 items-center gap-1 px-3", !sidebar && "pl-22")} onMouseDown={dragWindow}>
      <IconButton label={sidebar ? "Hide sidebar" : "Show sidebar"} keys="⌘\" onClick={() => set({ sidebar: !sidebar })}><PanelLeft /></IconButton>
      <button
        type="button" className="max-w-44 shrink-0 truncate rounded-lg px-2 py-1 text-[13px] text-ink-2 hover:bg-hover hover:text-ink"
        onClick={() => void (folder ? showScope({ type: "folder", id: folder.id }) : scope.type === "trash" ? showScope({ type: "all" }) : closeDocument())}
      >
        {folder?.name ?? "All writing"}
      </button>
      <span className="text-ink-3">/</span>
      <span className="min-w-0 truncate px-2 text-[13px] text-ink-3">{titleOf(doc?.title ?? "")}</span>
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <span role="status" className={cn("mr-3 text-[12.5px] text-ink-3 tabular-nums", save === "error" && "font-medium text-danger")}>
          {save === "error" ? "Not saved" : editor && prefs.wordCount && <Words editor={editor} />}
        </span>
        <IconButton label="Focus" keys="⌘⇧F" onClick={() => setFocus(true)}><SunDim /></IconButton>
        {(Object.keys(PANELS) as Panel[]).map((p) => {
          const Icon = PANELS[p].icon;
          return (
            <IconButton key={p} label={PANELS[p].label} on={panel === p} onClick={() => panel === p ? closePanel() : set({ panel: p, preview: null })}>
              <Icon />{counts[p] > 0 && <span className="text-xs font-medium tabular-nums">{counts[p]}</span>}
            </IconButton>
          );
        })}
        {meta && (
          <Menu>
            <MenuTrigger aria-label="Piece options" className="flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-hover hover:text-ink"><MoreHorizontal className="size-[17px]" /></MenuTrigger>
            <MenuContent align="end"><PieceMenuItems doc={meta} /></MenuContent>
          </Menu>
        )}
      </div>
    </header>
  );
}

function Words({ editor }: { editor: Editor }) {
  const { all, chosen } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { doc, selection: { from, to } } = e.state;
      return { all: countWords(doc.textBetween(0, doc.content.size, "\n")), chosen: from === to ? 0 : countWords(doc.textBetween(from, to, "\n")) };
    },
  });
  return <>{chosen ? `${chosen.toLocaleString()} of ${plural(all, "word")}` : plural(all, "word")}</>;
}

function SidePanel({ panel }: { panel: Panel }) {
  return (
    <aside aria-label={PANELS[panel].label} className="flex w-80 shrink-0 flex-col border-l border-line bg-side">
      <div className="flex h-12 shrink-0 items-center justify-between pr-2 pl-5" onMouseDown={dragWindow}>
        <h2 className="font-serif text-lg font-medium">{PANELS[panel].label}</h2>
        <IconButton label="Close" onClick={closePanel}><X /></IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {panel === "comments" ? <CommentsPanel /> : panel === "workshops" ? <WorkshopsPanel /> : <HistoryPanel />}
      </div>
    </aside>
  );
}

/** Controls that stay out of sight until the mouse moves. */
function FocusBar({ editor, px }: { editor: Editor; px: number }) {
  const wordCount = useDesk((s) => s.prefs.wordCount);
  const [shown, setShown] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const wake = () => { setShown(true); clearTimeout(timer.current); timer.current = setTimeout(() => setShown(false), 2200); };
    const hide = () => { clearTimeout(timer.current); setShown(false); };
    wake();
    window.addEventListener("mousemove", wake);
    editor.on("update", hide);
    return () => { clearTimeout(timer.current); window.removeEventListener("mousemove", wake); editor.off("update", hide); };
  }, [editor]);
  return (
    <>
      <div className="absolute inset-x-0 top-0 h-10" onMouseDown={dragWindow} />
      <div className={cn("absolute inset-x-0 bottom-6 z-30 mx-auto flex w-fit items-center gap-1 rounded-2xl border border-line bg-raised p-1.5 shadow-float transition-opacity duration-300 focus-within:opacity-100", shown ? "opacity-100" : "pointer-events-none opacity-0")}>
        <IconButton label="Smaller text" keys="⌘−" tipSide="top" onClick={() => zoom(-1)}><Minus /></IconButton>
        <button type="button" className="h-8 w-12 rounded-lg text-[13px] text-ink-2 tabular-nums hover:bg-hover" aria-label={`Text size ${px}, reset`} onClick={() => zoom(null)}>{px}</button>
        <IconButton label="Larger text" keys="⌘+" tipSide="top" onClick={() => zoom(1)}><Plus /></IconButton>
        <span className="mx-1 h-5 w-px bg-line" />
        {wordCount && (
          <>
            <span className="px-2 text-[13px] text-ink-3 tabular-nums"><Words editor={editor} /></span>
            <span className="mx-1 h-5 w-px bg-line" />
          </>
        )}
        <IconButton label="Full screen" tipSide="top" onClick={() => void toggleFullscreen()}><Maximize /></IconButton>
        <Button onClick={() => setFocus(false)}><Shrink /> Done</Button>
      </div>
    </>
  );
}

function VersionPreview() {
  const { preview, size } = useDesk();
  const [changes, setChanges] = useState(false);
  // The editor stays mounted but hidden behind the preview, so it holds the piece as it is now.
  const now = changes ? JSON.stringify(getEditor()?.getJSON() ?? {}) : "";
  if (!preview) return null;
  const { meta, content } = preview;
  return (
    <>
      <div className="mx-4 mt-1 flex shrink-0 items-center gap-2 rounded-xl bg-accent-soft py-1.5 pr-1.5 pl-4 text-[13px]">
        <span className="min-w-0 truncate"><strong className="font-semibold">{meta.label ?? `${dayLabel(meta.createdAt)}, ${clock(meta.createdAt)}`}</strong></span>
        <div className="ml-auto flex shrink-0 gap-1">
          <Button aria-pressed={changes} onClick={() => setChanges(!changes)}>{changes ? "Show as it was" : "Compare with now"}</Button>
          <Button onClick={() => set({ preview: null })}>Close</Button>
          <Button variant="primary" onClick={() => void restoreVersion()}>Restore</Button>
        </div>
      </div>
      <div className="page min-h-0 flex-1 overflow-y-auto" style={{ "--size": `${size.page}px` } as CSSProperties}>
        <div className="page-column pt-8 pb-32">
          <h1 className="page-title">{titleOf(meta.title)}</h1>
          <div className="mt-[1.6em]">
            {changes ? (
              <>
                <p className="mb-5 text-[13px] text-ink-3">What changed from this version to the piece as it is now.</p>
                <DiffView before={content} after={now} />
              </>
            ) : <ReadOnly key={meta.id} content={content} />}
          </div>
        </div>
      </div>
    </>
  );
}
