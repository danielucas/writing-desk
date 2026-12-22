import { useEditorState } from "@tiptap/react";
import { Check, MessageSquareText, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cancelComment, deleteComment, editComment, getEditor, reply, resolveComment, showComment, submitComment } from "@/desk";
import { commentRanges } from "@/editor/anchors";
import type { Comment } from "@/lib/backend";
import { cn, when } from "@/lib/utils";
import { useDesk } from "@/store";
import { Button, IconButton, Menu, MenuContent, MenuItem, MenuTrigger } from "../ui";
import { PanelEmpty } from "./Panel";

export function CommentsPanel() {
  const { comments, draft, activeComment } = useDesk();
  const [showResolved, setShowResolved] = useState(false);
  const positions = useEditorState({
    editor: getEditor(),
    selector: ({ editor }) => Object.fromEntries([...(editor ? commentRanges(editor.state.doc) : [])].map(([id, r]) => [id, r.from])),
    equalityFn: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  }) ?? {};
  const threads = comments.filter((c) => !c.parentId).sort((a, b) => (positions[a.id] ?? Infinity) - (positions[b.id] ?? Infinity) || a.createdAt - b.createdAt);
  const openThreads = threads.filter((t) => !t.resolvedAt);
  const resolved = threads.filter((t) => t.resolvedAt);
  const card = (t: Comment) => (
    <Thread key={t.id} root={t} replies={comments.filter((c) => c.parentId === t.id)} active={activeComment === t.id} attached={t.id in positions} />
  );
  return (
    <div className="space-y-2.5 p-3">
      {draft && (
        <div className="rise rounded-xl border border-accent bg-raised p-3">
          <Quote text={draft.quote} />
          <Compose autoFocus placeholder="Add a comment" action="Comment" onSubmit={submitComment} onCancel={cancelComment} />
        </div>
      )}
      {openThreads.map(card)}
      {!openThreads.length && !draft && (
        <PanelEmpty icon={<MessageSquareText />} title="No open comments">Select some text, or an image, and choose Comment.</PanelEmpty>
      )}
      {resolved.length > 0 && (
        <Button className="w-full" aria-expanded={showResolved} onClick={() => setShowResolved(!showResolved)}>
          {showResolved ? "Hide resolved" : `Show ${resolved.length} resolved`}
        </Button>
      )}
      {showResolved && resolved.map(card)}
    </div>
  );
}

const Quote = ({ text }: { text: string }) => <p className="mb-2 line-clamp-2 border-l-2 border-amber-strong pl-2 text-[12.5px] leading-snug text-ink-3">{text}</p>;

function Thread({ root, replies, active, attached }: { root: Comment; replies: Comment[]; active: boolean; attached: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (active) box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [active]);
  return (
    <div
      ref={box} onClick={() => { if (!active) showComment(root.id); }}
      className={cn("rounded-xl border border-line bg-raised p-3 transition-shadow", active ? "border-amber-strong shadow-float" : "hover:border-ink-3/40", root.resolvedAt && !active && "opacity-70")}
    >
      <Quote text={root.quote} />
      {!attached && <p className="mb-2 text-xs text-ink-3">This text is no longer in the piece.</p>}
      <Entry c={root} root />
      {replies.map((r) => <div key={r.id} className="mt-2.5 border-t border-line pt-2.5"><Entry c={r} /></div>)}
      {active && !root.resolvedAt && (
        <div className="mt-2.5 border-t border-line pt-2.5"><Compose placeholder="Reply" action="Reply" onSubmit={(b) => reply(root.id, b)} /></div>
      )}
    </div>
  );
}

function Entry({ c, root }: { c: Comment; root?: boolean }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return <Compose autoFocus initial={c.body} placeholder="Edit" action="Save" onSubmit={async (b) => { await editComment(c.id, b); setEditing(false); }} onCancel={() => setEditing(false)} />;
  }
  return (
    <div className="group/entry relative">
      <p className="selectable pr-14 text-[13.5px] leading-relaxed whitespace-pre-wrap">{c.body}</p>
      <p className="mt-0.5 text-xs text-ink-3">{when(c.createdAt)}{c.updatedAt > c.createdAt && ", edited"}{c.resolvedAt && ", resolved"}</p>
      <div className="absolute -top-1 -right-1 flex opacity-0 group-hover/entry:opacity-100 focus-within:opacity-100 has-[[data-state=open]]:opacity-100" onClick={(e) => e.stopPropagation()}>
        {root && (c.resolvedAt
          ? <IconButton label="Reopen" className="h-7 min-w-7" onClick={() => void resolveComment(c.id, false)}><RotateCcw /></IconButton>
          : <IconButton label="Resolve" className="h-7 min-w-7" onClick={() => void resolveComment(c.id, true)}><Check /></IconButton>)}
        <Menu>
          <MenuTrigger aria-label="Comment options" className="flex size-7 items-center justify-center rounded-lg text-ink-3 hover:bg-hover hover:text-ink"><MoreHorizontal className="size-4" /></MenuTrigger>
          <MenuContent align="end" className="min-w-36" onCloseAutoFocus={(e) => e.preventDefault()}>
            <MenuItem onSelect={() => setEditing(true)}><Pencil /> Edit</MenuItem>
            <MenuItem danger onSelect={() => void deleteComment(c.id)}><Trash2 /> {root ? "Delete thread" : "Delete"}</MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </div>
  );
}

function Compose({ initial = "", placeholder, action, autoFocus, onSubmit, onCancel }: {
  initial?: string; placeholder: string; action: string; autoFocus?: boolean; onSubmit: (body: string) => Promise<void>; onCancel?: () => void;
}) {
  const [body, setBody] = useState(initial);
  const send = async () => { if (body.trim()) { await onSubmit(body.trim()); setBody(""); } };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void send(); }} onClick={(e) => e.stopPropagation()}>
      <textarea
        autoFocus={autoFocus} aria-label={placeholder} placeholder={placeholder} value={body} onChange={(e) => setBody(e.target.value)} rows={1}
        className="field-sizing-content max-h-60 min-h-6 w-full resize-none bg-transparent text-[13.5px] leading-relaxed outline-none"
        onFocus={(e) => { if (initial) e.target.setSelectionRange(body.length, body.length); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
          if (e.key === "Escape" && onCancel) { e.stopPropagation(); onCancel(); }
        }}
      />
      {(body.trim() || onCancel) && (
        <div className="mt-1.5 flex justify-end gap-1">
          {onCancel && <Button className="h-7" onClick={onCancel}>Cancel</Button>}
          <Button type="submit" variant="primary" className="h-7" disabled={!body.trim()}>{action}</Button>
        </div>
      )}
    </form>
  );
}
