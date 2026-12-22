/**
 * Branching a passage out of a piece and merging it back.
 *
 * A passage is anchored inside the piece by id, so it survives edits around it.
 * Part of one paragraph is anchored with a mark ("inline"); anything larger is
 * widened to whole top-level blocks, each carrying the id as an attribute ("block").
 * Everything here works on a plain Transform, so a merge can also run on a piece
 * that isn't open in the editor.
 */
import type { JSONContent } from "@tiptap/core";
import { Fragment, Slice, type Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, type Selection } from "@tiptap/pm/state";
import type { Transform } from "@tiptap/pm/transform";
import type { PassageMode } from "@/lib/backend/types";
import type { Range } from "./anchors";

export interface Passage extends Range { mode: PassageMode }

export function passageFromSelection(doc: PMNode, sel: Selection): Passage | null {
  if (sel.empty) return null;
  if (sel instanceof NodeSelection && sel.node.isBlock) {
    const $p = doc.resolve(sel.from);
    return $p.depth === 0
      ? { mode: "block", from: sel.from, to: sel.to }
      : { mode: "block", from: $p.before(1), to: $p.after(1) };
  }
  const $from = sel.$from;
  let $to = sel.$to;
  // Triple-click selects up to the start of the next block; that block wasn't meant.
  if ($to.depth > 0 && $to.parentOffset === 0 && !$from.sameParent($to)) {
    const end = $to.before(1);
    if (end > $from.pos) {
      let last = doc.resolve(end).nodeBefore;
      let pos = end - 1;
      while (last && !last.isTextblock && last.lastChild) { last = last.lastChild; pos--; }
      $to = doc.resolve(pos);
    }
  }
  if ($from.sameParent($to) && $from.parent.isTextblock) {
    return $from.pos === $to.pos ? null : { mode: "inline", from: $from.pos, to: $to.pos };
  }
  return {
    mode: "block",
    from: $from.depth > 0 ? $from.before(1) : $from.pos,
    to: $to.depth > 0 ? $to.after(1) : $to.pos,
  };
}

export function anchorPassage(tr: Transform, p: Passage, id: string): void {
  if (p.mode === "inline") {
    tr.addMark(p.from, p.to, tr.doc.type.schema.marks.workshop.create({ id }));
    return;
  }
  tr.doc.forEach((_n, pos) => { if (pos >= p.from && pos < p.to) tr.setNodeAttribute(pos, "workshopId", id); });
}

export function releasePassage(tr: Transform, id: string): void {
  tr.doc.descendants((n, pos) => {
    if (n.attrs.workshopId === id) tr.setNodeAttribute(pos, "workshopId", null);
    for (const m of n.marks) if (m.type.name === "workshop" && m.attrs.id === id) tr.removeMark(pos, pos + n.nodeSize, m);
  });
}

export function findPassage(doc: PMNode, id: string): Passage | null {
  let from = -1;
  let to = -1;
  let mode: PassageMode = "inline";
  doc.descendants((n, pos) => {
    const block = n.attrs.workshopId === id;
    if (!block && !n.marks.some((m) => m.type.name === "workshop" && m.attrs.id === id)) return;
    if (block) mode = "block";
    if (from < 0) from = pos;
    to = Math.max(to, pos + n.nodeSize);
  });
  return from < 0 ? null : { mode, from, to };
}

/** Ids of workshops whose passage touches this range. */
export function workshopsIn(doc: PMNode, { from, to }: Range): Set<string> {
  const ids = new Set<string>();
  doc.nodesBetween(from, to, (n) => {
    if (n.attrs.workshopId) ids.add(n.attrs.workshopId);
    for (const m of n.marks) if (m.type.name === "workshop") ids.add(m.attrs.id);
  });
  return ids;
}

/** Drop anchors from document JSON: always workshop ones, and comment ones when asked. */
export function stripAnchors(json: JSONContent, comments = false): JSONContent {
  const out: JSONContent = { ...json };
  if (out.attrs) {
    out.attrs = { ...out.attrs };
    if ("workshopId" in out.attrs) out.attrs.workshopId = null;
    if (comments && "commentId" in out.attrs) out.attrs.commentId = null;
  }
  if (out.marks) {
    const marks = out.marks.filter((m) => m.type !== "workshop" && !(comments && m.type === "comment"));
    if (marks.length) out.marks = marks;
    else delete out.marks;
  }
  if (out.content) {
    // Dropping a mark can leave equal neighbours that ProseMirror would store as one text node.
    const merged: JSONContent[] = [];
    for (const child of out.content.map((c) => stripAnchors(c, comments))) {
      const prev = merged.at(-1);
      if (prev?.type === "text" && child.type === "text" && JSON.stringify(prev.marks) === JSON.stringify(child.marks)) {
        merged[merged.length - 1] = { ...prev, text: `${prev.text}${child.text}` };
      } else merged.push(child);
    }
    out.content = merged;
  }
  return out;
}

/** The passage as a document of its own. */
export function passageDoc(doc: PMNode, p: Passage): JSONContent {
  const content = doc.slice(p.from, p.to).content;
  const nodes = (content.toJSON() ?? []) as JSONContent[];
  const isInline = content.firstChild?.isInline ?? false;
  return stripAnchors({ type: "doc", content: isInline ? [{ type: "paragraph", content: nodes }] : nodes });
}

export const samePassage = (a: JSONContent, b: JSONContent) => {
  const key = (j: JSONContent) => JSON.stringify(dropDefaults(stripAnchors(j, true)));
  return key(a) === key(b);
};

/** `{textAlign: null}` and no attrs at all mean the same thing. */
function dropDefaults(j: JSONContent): JSONContent {
  const attrs = Object.entries(j.attrs ?? {}).filter(([, v]) => v !== null).sort(([a], [b]) => a.localeCompare(b));
  const { attrs: _a, content, ...rest } = j;
  return {
    ...rest,
    ...(attrs.length ? { attrs: Object.fromEntries(attrs) } : {}),
    ...(content?.length ? { content: content.map(dropDefaults) } : {}),
  };
}

export type MergeResult =
  | { result: "merged"; from: number; to: number }
  | { result: "conflict"; current: JSONContent }
  | { result: "missing" };

export function mergePassage(tr: Transform, w: { id: string; base: string; content: string }, force = false): MergeResult {
  const p = findPassage(tr.doc, w.id);
  if (!p) return { result: "missing" };
  const current = passageDoc(tr.doc, p);
  if (!force && !samePassage(current, JSON.parse(w.base))) return { result: "conflict", current };

  const { schema } = tr.doc.type;
  const next = Fragment.fromJSON(schema, stripAnchors(JSON.parse(w.content)).content ?? []);
  const plain = (n: PMNode | null | undefined) => n?.type.name === "paragraph";
  if (p.mode === "block") tr.replaceWith(p.from, p.to, next);
  else if (next.childCount === 1 && plain(next.firstChild)) tr.replaceWith(p.from, p.to, next.firstChild!.content);
  else tr.replaceRange(p.from, p.to, new Slice(next, plain(next.firstChild) ? 1 : 0, plain(next.lastChild) ? 1 : 0));
  releasePassage(tr, w.id);
  return { result: "merged", from: p.from, to: tr.mapping.map(p.to) };
}
