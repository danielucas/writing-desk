/** The writing surface shared by pieces and workshops: text, footnotes, images, links and the selection menu. */
import type { Editor, JSONContent } from "@tiptap/core";
import { Document } from "@tiptap/extension-document";
import { NodeSelection } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, FlaskConical, Italic, Link2, MessageSquareText, Trash2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { RichInline } from "@/components/RichInline";
import { Button, field, IconButton } from "@/components/ui";
import { api } from "@/lib/backend";
import { cn, message } from "@/lib/utils";
import { openExternal } from "@/lib/windows";
import { toast, useDesk } from "@/store";
import { footnotes, type FootnoteEntry } from "./anchors";
import { extensions } from "./extensions";
import { focusText } from "./focus";

export interface SurfaceProps {
  content: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** Set in focus mode, where the typewriter owns scrolling. */
  holdScroll?: boolean;
  onReady: (editor: Editor | null) => void;
  onChange: () => void;
  onComment?: () => void;
  onWorkshop?: () => void;
  onAnchorClick?: (anchor: { comment?: string; workshop?: string }) => void;
}

/** Lets the toolbar and menu commands open things that live inside the surface. */
type SurfaceEvent = "footnote" | "link";
const listeners = new Set<(e: SurfaceEvent) => void>();
export const surfaceDo = (e: SurfaceEvent) => listeners.forEach((fn) => fn(e));

export async function insertImages(editor: Editor, files: Iterable<File>, pos?: number): Promise<void> {
  for (const file of [...files].filter((f) => f.type.startsWith("image/"))) {
    try {
      const name = await api.saveImage(file);
      const at = pos === undefined ? undefined : Math.min(pos, editor.state.doc.content.size);
      editor.commands.insertFigure(name, at);
      focusText(editor);
    } catch (e) { toast(`Couldn't add that image: ${message(e)}`, { tone: "error" }); }
  }
}

const hasImage = (d: DataTransfer | null) => [...(d?.files ?? [])].some((f) => f.type.startsWith("image/"));

export function Surface(props: SurfaceProps) {
  const latest = useRef(props);
  latest.current = props;
  const wrap = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState<{ id: string; editing: boolean } | null>(null);
  const [link, setLink] = useState(false);

  const spelling = useDesk((s) => s.prefs.spelling);

  const editor = useEditor({
    extensions: extensions(props.placeholder),
    content: JSON.parse(props.content),
    autofocus: props.autoFocus ? "end" : false,
    editorProps: {
      attributes: { class: "prose", spellcheck: String(spelling), role: "textbox", "aria-multiline": "true", "aria-label": "Text" },
      handleScrollToSelection: () => latest.current.holdScroll ?? false,
      handlePaste: (_v, e) => {
        // Copied web text often carries an image rendition too; prefer the text.
        if (!hasImage(e.clipboardData) || e.clipboardData?.types.includes("text/html")) return false;
        void insertImages(editorRef.current!, e.clipboardData!.files);
        return true;
      },
      handleDrop: (view, e, _slice, moved) => {
        if (moved || !hasImage(e.dataTransfer)) return false;
        e.preventDefault();
        const hit = view.posAtCoords({ left: e.clientX, top: e.clientY });
        const $at = view.state.doc.resolve(hit?.pos ?? view.state.doc.content.size);
        void insertImages(editorRef.current!, e.dataTransfer!.files, $at.depth > 0 ? $at.after(1) : $at.pos);
        return true;
      },
    },
    onUpdate: () => latest.current.onChange(),
  });
  const editorRef = useRef(editor);
  editorRef.current = editor;

  useEffect(() => {
    latest.current.onReady(editor);
    return () => latest.current.onReady(null);
  }, [editor]);

  const notes = useEditorState({
    editor,
    selector: ({ editor: e }) => footnotes(e.state.doc),
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  }) ?? [];

  const addFootnote = useCallback(() => {
    const id = crypto.randomUUID();
    const { to } = editor.state.selection;
    if (!editor.chain().insertContentAt(to, { type: "footnote", attrs: { id, note: [] } }).run()) return;
    setNote({ id, editing: true });
  }, [editor]);

  useEffect(() => {
    const fn = (e: SurfaceEvent) => {
      if (e === "footnote") addFootnote();
      else setLink(true);
    };
    listeners.add(fn);
    return () => void listeners.delete(fn);
  }, [addFootnote]);

  const onClick = (e: MouseEvent) => {
    const el = e.target as HTMLElement;
    const ref = el.closest<HTMLElement>(".footnote-ref");
    if (ref) return setNote({ id: ref.dataset.footnote!, editing: true });
    const a = el.closest("a");
    if (a && (e.metaKey || e.ctrlKey)) { e.preventDefault(); return void openExternal(a.href); }
    if (!editor.state.selection.empty && !(editor.state.selection instanceof NodeSelection)) return;
    const comment = el.closest<HTMLElement>("[data-comment-id]")?.dataset.commentId;
    const workshop = el.closest<HTMLElement>("[data-workshop-id]")?.dataset.workshopId;
    if (comment || workshop) latest.current.onAnchorClick?.({ comment, workshop });
  };

  const onHover = (e: MouseEvent) => {
    const ref = (e.target as HTMLElement).closest<HTMLElement>(".footnote-ref");
    if (note?.editing) return;
    if (ref) { if (note?.id !== ref.dataset.footnote) setNote({ id: ref.dataset.footnote!, editing: false }); }
    else if (note) setNote(null);
  };

  const entry = note && notes.find((n) => n.id === note.id);
  return (
    <div ref={wrap} className="relative" onClick={onClick} onMouseOver={onHover} onMouseLeave={() => { if (!note?.editing) setNote(null); }}>
      <EditorContent editor={editor} />
      {entry && (
        <FootnotePopover
          key={`${entry.id}${note.editing}`} editor={editor} wrap={wrap} entry={entry} index={notes.indexOf(entry) + 1}
          editing={note.editing} onClose={() => setNote(null)}
        />
      )}
      {link && <LinkPopover editor={editor} wrap={wrap} onClose={() => setLink(false)} />}
      {!link && !note?.editing && (
        <SelectionMenu editor={editor} wrap={wrap} onLink={() => setLink(true)} onComment={props.onComment} onWorkshop={props.onWorkshop} />
      )}
      {notes.length > 0 && (
        <ol className="mt-[3.5em] space-y-1 border-t border-line pt-[1.2em] text-[0.8em] leading-relaxed text-ink-2" aria-label="Footnotes">
          {notes.map((n, i) => (
            <li key={n.id}>
              <button
                type="button"
                className="flex w-full gap-2.5 rounded-md px-2 py-1 text-left transition-colors hover:bg-hover"
                onClick={(e) => {
                  e.stopPropagation();
                  wrap.current?.querySelector(`[data-footnote="${n.id}"]`)?.scrollIntoView({ block: "center" });
                  setNote({ id: n.id, editing: true });
                }}
              >
                <span className="min-w-[1.2em] font-semibold text-accent tabular-nums">{i + 1}</span>
                <span>{n.note.length ? <RichInline nodes={n.note} /> : <em className="text-ink-3">Empty note</em>}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/* ── things that float over the text (positioned inside the surface, so they scroll with it) ── */

type Wrap = React.RefObject<HTMLDivElement | null>;

function useSpot(wrap: Wrap, width: number, target: () => { left: number; right: number; top: number; bottom: number } | null) {
  const box = wrap.current?.getBoundingClientRect();
  const t = target();
  if (!box || !t) return null;
  const center = (t.left + t.right) / 2 - box.left - width / 2;
  return { left: Math.max(0, Math.min(center, box.width - width)), above: t.top - box.top, below: t.bottom - box.top, viewportTop: t.top };
}

const NoteDoc = Document.extend({ content: "paragraph" });

function FootnotePopover({ editor, wrap, entry, index, editing, onClose }: {
  editor: Editor; wrap: Wrap; entry: FootnoteEntry; index: number; editing: boolean; onClose: () => void;
}) {
  const spot = useSpot(wrap, 340, () => wrap.current?.querySelector(`[data-footnote="${entry.id}"]`)?.getBoundingClientRect() ?? null);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  const at = useCallback(() => footnotes(editor.state.doc).find((f) => f.id === entry.id), [editor, entry.id]);
  const remove = useCallback(() => {
    const f = at();
    if (f) editor.view.dispatch(editor.state.tr.delete(f.pos, f.pos + 1));
  }, [editor, at]);
  const finish = useCallback((refocus: boolean) => {
    const f = at();
    if (f && !f.note.length) remove();
    if (refocus) focusText(editor, f?.note.length ? f.pos + 1 : undefined);
    close.current();
  }, [editor, at, remove]);

  const mini = useEditor({
    extensions: [
      StarterKit.configure({ document: false, heading: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, blockquote: false, horizontalRule: false, code: false, codeBlock: false, trailingNode: false, link: { openOnClick: false } }),
      NoteDoc,
    ],
    content: { type: "doc", content: [{ type: "paragraph", content: entry.note }] },
    editable: editing,
    autofocus: editing ? "end" : false,
    editorProps: {
      attributes: { "aria-label": `Footnote ${index}`, class: "min-h-[1.5em]" },
      handleKeyDown: (_v, e) => {
        if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); finish(true); return true; }
        return false;
      },
    },
    onUpdate: ({ editor: m }) => {
      const f = at();
      const note = ((m.getJSON() as JSONContent).content?.[0].content ?? []) as JSONContent[];
      if (f) editor.view.dispatch(editor.state.tr.setNodeAttribute(f.pos, "note", note));
    },
  });

  useEffect(() => {
    if (!editing) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) finish(false); };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [editing, finish]);

  if (!spot || (!editing && !entry.note.length)) return null;
  return (
    <div
      ref={box} data-no-drag onClick={(e) => e.stopPropagation()}
      className={cn("rise absolute z-20 w-[340px] rounded-xl border border-line bg-raised p-3 text-[14px] leading-relaxed shadow-float", !editing && "pointer-events-none")}
      style={{ left: spot.left, top: spot.below + 8 }}
    >
      <div className="flex gap-2.5">
        <span className="font-semibold text-accent tabular-nums">{index}</span>
        <div className="min-w-0 flex-1 [&_a]:text-accent [&_a]:underline"><EditorContent editor={mini} /></div>
      </div>
      {editing && (
        <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-xs text-ink-3">
          <span>Return to finish</span>
          <button type="button" className="flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-hover hover:text-danger" onClick={() => { remove(); close.current(); focusText(editor); }}>
            <Trash2 className="size-3.5" /> Remove
          </button>
        </div>
      )}
    </div>
  );
}

function LinkPopover({ editor, wrap, onClose }: { editor: Editor; wrap: Wrap; onClose: () => void }) {
  const [url, setUrl] = useState<string>(() => editor.getAttributes("link").href ?? "");
  const existing = editor.isActive("link");
  const { from, to } = editor.state.selection;
  const spot = useSpot(wrap, 340, () => {
    const [a, b] = [editor.view.coordsAtPos(from), editor.view.coordsAtPos(to)];
    return { left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: a.top, bottom: b.bottom };
  });
  const apply = (href: string) => {
    const chain = editor.chain().focus().extendMarkRange("link");
    const full = /^[a-z][a-z\d+.-]*:/i.test(href) ? href : href.includes("@") && !href.includes("/") ? `mailto:${href}` : `https://${href}`;
    if (!href) chain.unsetLink().run();
    else if (from === to && !existing) editor.chain().focus().insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href: full } }] }).run();
    else chain.setLink({ href: full }).run();
    onClose();
  };
  if (!spot) return null;
  return (
    <form
      className="rise absolute z-20 flex w-[340px] gap-1.5 rounded-xl border border-line bg-raised p-1.5 shadow-float" style={{ left: spot.left, top: spot.below + 8 }}
      onSubmit={(e) => { e.preventDefault(); apply(url.trim()); }} onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); focusText(editor); } }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onClose(); }}
    >
      <input autoFocus aria-label="Link address" placeholder="Paste or type a link" className={cn(field, "h-8 py-0")} value={url} onChange={(e) => setUrl(e.target.value)} />
      <Button type="submit" variant="primary">{existing && !url.trim() ? "Remove" : "Link"}</Button>
    </form>
  );
}

function SelectionMenu({ editor, wrap, onLink, onComment, onWorkshop }: {
  editor: Editor; wrap: Wrap; onLink: () => void; onComment?: () => void; onWorkshop?: () => void;
}) {
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      from: e.state.selection.from, to: e.state.selection.to, focused: e.isFocused,
      node: e.state.selection instanceof NodeSelection ? e.state.selection.node.type.name : null,
      bold: e.isActive("bold"), italic: e.isActive("italic"), link: e.isActive("link"),
    }),
  });
  useEffect(() => {
    // Wait for the drag to finish; a menu that chases the mouse gets in the way.
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setHeld(true); };
    const up = () => setTimeout(() => setHeld(false), 0);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("pointerup", up, true); };
  }, []);
  const show = !held && s.focused && s.from !== s.to && (!s.node || s.node === "figure");
  useLayoutEffect(() => { if (box.current) setWidth(box.current.offsetWidth); }, [show, s.node]);
  const spot = useSpot(wrap, width, () => {
    if (!show) return null;
    if (s.node) return (editor.view.nodeDOM(s.from) as HTMLElement | null)?.getBoundingClientRect() ?? null;
    const [a, b] = [editor.view.coordsAtPos(s.from), editor.view.coordsAtPos(s.to, -1)];
    const oneLine = Math.abs(a.top - b.top) < 4;
    return { left: a.left, right: oneLine ? b.right : a.left + 260, top: a.top, bottom: b.bottom };
  });
  if (!show || !spot) return null;
  const keep = (e: MouseEvent) => e.preventDefault();
  return (
    <div
      ref={box} role="toolbar" aria-label="Selection" onMouseDown={keep} onClick={(e) => e.stopPropagation()}
      className="rise absolute z-20 flex items-center gap-0.5 rounded-xl border border-line bg-raised p-1 text-[13px] shadow-float"
      style={{ left: spot.left, top: spot.viewportTop < 110 ? spot.below + 8 : spot.above - 48 }}
    >
      {!s.node && (
        <>
          <IconButton label="Bold" keys="⌘B" on={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}><Bold /></IconButton>
          <IconButton label="Italic" keys="⌘I" on={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic /></IconButton>
          <IconButton label="Link" on={s.link} onClick={onLink}><Link2 /></IconButton>
        </>
      )}
      {!s.node && (onComment || onWorkshop) && <span className="mx-1 h-5 w-px bg-line" />}
      {onComment && <Button className="px-2" onClick={onComment}><MessageSquareText /> Comment</Button>}
      {onWorkshop && <Button className="px-2" onClick={onWorkshop}><FlaskConical /> Workshop</Button>}
    </div>
  );
}
