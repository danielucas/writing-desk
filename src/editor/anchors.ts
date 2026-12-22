/** Things that point into the text: footnotes, comments, workshop passages and the draft highlight. */
import { Extension, Mark, Node, type JSONContent } from "@tiptap/core";
import { Fragment, Slice, type Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/** A footnote reference. Its text travels with it as inline JSON; the number is a CSS counter. */
export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return {
      id: { default: "", parseHTML: (el) => el.getAttribute("data-footnote"), renderHTML: (a) => ({ "data-footnote": a.id }) },
      note: {
        default: [],
        parseHTML: (el) => JSON.parse(el.getAttribute("data-note") ?? "[]"),
        renderHTML: (a) => ({ "data-note": JSON.stringify(a.note) }),
      },
    };
  },
  parseHTML: () => [{ tag: "sup[data-footnote]" }],
  renderHTML: ({ HTMLAttributes }) => ["sup", { ...HTMLAttributes, class: "footnote-ref" }],
});

export interface FootnoteEntry { id: string; pos: number; note: JSONContent[] }

export function footnotes(doc: PMNode): FootnoteEntry[] {
  const out: FootnoteEntry[] = [];
  doc.descendants((n, pos) => { if (n.type.name === "footnote") out.push({ id: n.attrs.id, pos, note: n.attrs.note }); });
  return out;
}

const idMark = (name: string, attr: string) => Mark.create({
  name,
  inclusive: false,
  // Threads on overlapping passages must be able to coexist.
  excludes: "",
  addAttributes: () => ({ id: { default: null, parseHTML: (el) => el.getAttribute(attr), renderHTML: (a) => ({ [attr]: a.id }) } }),
  parseHTML: () => [{ tag: `span[${attr}]` }],
  renderHTML: ({ HTMLAttributes }) => ["span", HTMLAttributes, 0],
});

export const CommentMark = idMark("comment", "data-comment-id");
/** Marks part of one paragraph as being workshopped. Whole blocks carry `workshopId` instead. */
export const WorkshopMark = idMark("workshop", "data-workshop-id");

export const BLOCKS = ["paragraph", "heading", "bulletList", "orderedList", "blockquote", "horizontalRule", "figure"];

export const WorkshopBlocks = Extension.create({
  name: "workshopBlocks",
  addGlobalAttributes: () => [{
    types: BLOCKS,
    attributes: {
      workshopId: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-workshop-id"),
        renderHTML: (a) => (a.workshopId ? { "data-workshop-id": a.workshopId } : {}),
      },
    },
  }],
});

/* ── comment positions ── */

export interface Range { from: number; to: number }

/** Where each comment thread sits now. A thread missing from the map has lost its text. */
export function commentRanges(doc: PMNode): Map<string, Range> {
  const out = new Map<string, Range>();
  const add = (id: string, from: number, to: number) => {
    const r = out.get(id);
    out.set(id, r ? { from: Math.min(r.from, from), to: Math.max(r.to, to) } : { from, to });
  };
  doc.descendants((n, pos) => {
    if (n.attrs.commentId) add(n.attrs.commentId, pos, pos + n.nodeSize);
    for (const m of n.marks) if (m.type.name === "comment") add(m.attrs.id, pos, pos + n.nodeSize);
  });
  return out;
}

export function addCommentAnchor(tr: Transaction, { from, to }: Range, id: string): Transaction {
  const node = tr.doc.nodeAt(from);
  if (node?.type.name === "figure" && from + node.nodeSize === to) tr.setNodeAttribute(from, "commentId", id);
  else tr.addMark(from, to, tr.doc.type.schema.marks.comment.create({ id }));
  return tr.setMeta("addToHistory", false);
}

export function removeCommentAnchor(tr: Transaction, id: string): Transaction {
  tr.doc.descendants((n, pos) => {
    if (n.attrs.commentId === id) tr.setNodeAttribute(pos, "commentId", null);
    for (const m of n.marks) if (m.type.name === "comment" && m.attrs.id === id) tr.removeMark(pos, pos + n.nodeSize, m);
  });
  return tr.setMeta("addToHistory", false);
}

/* ── draft highlight: keeps a passage visibly selected while focus is in a comment box ── */

const draftKey = new PluginKey<DecorationSet>("draft");

export const DraftHighlight = Extension.create({
  name: "draftHighlight",
  addProseMirrorPlugins: () => [new Plugin<DecorationSet>({
    key: draftKey,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, set) {
        const next = tr.getMeta(draftKey) as Range | null | undefined;
        if (next === null) return DecorationSet.empty;
        if (!next) return set.map(tr.mapping, tr.doc);
        const isNode = tr.doc.nodeAt(next.from)?.type.name === "figure";
        const make = isNode ? Decoration.node : Decoration.inline;
        return DecorationSet.create(tr.doc, [make(next.from, next.to, { class: "draft-highlight" })]);
      },
    },
    props: { decorations: (s) => draftKey.getState(s) },
  })],
});

export const setDraft = (tr: Transaction, range: Range | null) => tr.setMeta(draftKey, range);
export function draftRange(state: EditorState): Range | null {
  const d = draftKey.getState(state)?.find()[0];
  return d ? { from: d.from, to: d.to } : null;
}

/* ── paste: copied anchors must not point two places at once ── */

export const CleanPaste = Extension.create({
  name: "cleanPaste",
  addProseMirrorPlugins: () => [new Plugin({
    props: {
      transformPasted(slice, view) {
        const comments = commentRanges(view.state.doc);
        const live = new Set<string>();
        view.state.doc.descendants((n) => {
          if (n.attrs.workshopId) live.add(n.attrs.workshopId);
          for (const m of n.marks) if (m.type.name === "workshop") live.add(m.attrs.id);
        });
        const taken = (type: string, id: string) => (type === "comment" ? comments.has(id) : live.has(id));
        const walk = (f: Fragment): Fragment => {
          const out: PMNode[] = [];
          f.forEach((n) => {
            const marks = n.marks.filter((m) => !["comment", "workshop"].includes(m.type.name) || !taken(m.type.name, m.attrs.id));
            if (n.isText) return void out.push(n.mark(marks));
            const attrs = { ...n.attrs };
            if (attrs.workshopId && live.has(attrs.workshopId)) attrs.workshopId = null;
            if (attrs.commentId && comments.has(attrs.commentId)) attrs.commentId = null;
            if (n.type.name === "footnote") attrs.id = crypto.randomUUID();
            out.push(n.type.create(attrs, walk(n.content), marks));
          });
          return Fragment.fromArray(out);
        };
        return new Slice(walk(slice.content), slice.openStart, slice.openEnd);
      },
    },
  })],
});
