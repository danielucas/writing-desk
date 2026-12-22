import { getSchema, type JSONContent } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { AllSelection, NodeSelection, TextSelection } from "@tiptap/pm/state";
import { Transform } from "@tiptap/pm/transform";
import { describe, expect, it } from "vitest";
import { extensions } from "./extensions";
import { anchorPassage, findPassage, mergePassage, passageDoc, passageFromSelection, samePassage, workshopsIn } from "./passage";

const schema = getSchema(extensions());
const p = (text: string): JSONContent => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
const doc = (...content: JSONContent[]) => PMNode.fromJSON(schema, { type: "doc", content });
const texts = (d: PMNode) => { const out: string[] = []; d.forEach((n) => out.push(n.textContent)); return out; };
const at = (d: PMNode, text: string) => {
  let pos = -1;
  d.descendants((n, at) => { if (n.isText && n.text!.includes(text)) pos = at + n.text!.indexOf(text); });
  return pos;
};

/** Open a workshop on a selection; returns the anchored piece and the workshop row. */
function branch(d: PMNode, from: number, to: number) {
  const passage = passageFromSelection(d, TextSelection.create(d, from, to))!;
  const tr = new Transform(d);
  const base = JSON.stringify(passageDoc(d, passage));
  anchorPassage(tr, passage, "w1");
  return { piece: tr.doc, passage, w: { id: "w1", base, content: base } };
}
const doc2json = (...content: JSONContent[]) => JSON.stringify({ type: "doc", content });

describe("choosing a passage", () => {
  const d = doc(p("One two three"), p("Second"), p("Third"));

  it("keeps an exact range inside one paragraph", () => {
    expect(passageFromSelection(d, TextSelection.create(d, 5, 8))).toEqual({ mode: "inline", from: 5, to: 8 });
  });
  it("widens a selection across paragraphs to whole blocks", () => {
    const sel = TextSelection.create(d, 5, at(d, "Second") + 2);
    const got = passageFromSelection(d, sel)!;
    expect(got.mode).toBe("block");
    expect(passageDoc(d, got).content!.map((n) => n.content![0].text)).toEqual(["One two three", "Second"]);
  });
  it("ignores the next paragraph a triple-click reaches into", () => {
    const got = passageFromSelection(d, TextSelection.create(d, 1, at(d, "Second")))!;
    expect(got).toEqual({ mode: "inline", from: 1, to: 14 });
  });
  it("handles select-all, images and an empty selection", () => {
    expect(passageFromSelection(d, new AllSelection(d))).toMatchObject({ mode: "block", from: 0, to: d.content.size });
    expect(passageFromSelection(d, TextSelection.create(d, 3))).toBeNull();
    const withImage = doc(p("a"), { type: "figure", attrs: { image: "x.png" } });
    expect(passageFromSelection(withImage, NodeSelection.create(withImage, 3))).toMatchObject({ mode: "block", from: 3 });
  });
});

describe("merging a passage back", () => {
  it("replaces only the words that were workshopped", () => {
    const d = doc(p("One two three"));
    const { piece, w } = branch(d, 5, 8);
    const tr = new Transform(piece);
    expect(mergePassage(tr, { ...w, content: doc2json(p("2")) }).result).toBe("merged");
    expect(texts(tr.doc)).toEqual(["One 2 three"]);
    expect(findPassage(tr.doc, "w1")).toBeNull();
    expect(() => tr.doc.check()).not.toThrow();
  });

  it("still lands in the right place after the piece was edited around it", () => {
    const { piece, w } = branch(doc(p("One two three"), p("End")), 5, 8);
    const tr = new Transform(piece);
    tr.insert(0, schema.nodes.paragraph.create(null, schema.text("New opening")));
    tr.insert(at(tr.doc, "End") + 3, schema.text("!"));
    expect(mergePassage(tr, { ...w, content: doc2json(p("TWO")) }).result).toBe("merged");
    expect(texts(tr.doc)).toEqual(["New opening", "One TWO three", "End!"]);
  });

  it("splits the paragraph when a few words grew into several paragraphs", () => {
    const { piece, w } = branch(doc(p("One two three")), 5, 8);
    const tr = new Transform(piece);
    mergePassage(tr, { ...w, content: doc2json(p("a"), p("b"), p("c")) });
    expect(texts(tr.doc)).toEqual(["One a", "b", "c three"]);
  });

  it("replaces whole blocks, including with nothing but other blocks", () => {
    const d = doc(p("One"), p("Two"), p("Three"));
    const { piece, w } = branch(d, 2, at(d, "Two") + 1);
    const tr = new Transform(piece);
    mergePassage(tr, { ...w, content: doc2json({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "H" }] }) });
    expect(texts(tr.doc)).toEqual(["H", "Three"]);
    expect(tr.doc.firstChild!.type.name).toBe("heading");
    expect(tr.doc.firstChild!.attrs.workshopId).toBeNull();
  });

  it("works inside a list item", () => {
    const list = { type: "bulletList", content: [{ type: "listItem", content: [p("alpha beta")] }, { type: "listItem", content: [p("gamma")] }] };
    const d = doc(list);
    const from = at(d, "beta");
    const { piece, w } = branch(d, from, from + 4);
    const tr = new Transform(piece);
    mergePassage(tr, { ...w, content: doc2json(p("BETA")) });
    expect(tr.doc.firstChild!.child(0).textContent).toBe("alpha BETA");
    expect(tr.doc.firstChild!.childCount).toBe(2);
  });

  it("reports a conflict when the passage itself changed, and merges when forced", () => {
    const { piece, w } = branch(doc(p("One two three")), 5, 8);
    const tr = new Transform(piece);
    tr.replaceWith(6, 7, schema.text("WW", tr.doc.nodeAt(6)!.marks));
    const steps = tr.steps.length;
    const got = mergePassage(tr, { ...w, content: doc2json(p("2")) });
    expect(got).toMatchObject({ result: "conflict", current: { content: [{ content: [{ text: "tWWo" }] }] } });
    expect(tr.steps.length).toBe(steps);
    expect(mergePassage(tr, { ...w, content: doc2json(p("2")) }, true).result).toBe("merged");
    expect(texts(tr.doc)).toEqual(["One 2 three"]);
  });

  it("does not call a new comment on the passage a conflict", () => {
    const { piece, w } = branch(doc(p("One two three")), 5, 8);
    const tr = new Transform(piece);
    tr.addMark(6, 7, schema.marks.comment.create({ id: "c" }));
    expect(mergePassage(tr, w).result).toBe("merged");
  });

  it("says so when the passage was deleted from the piece", () => {
    const { piece, w } = branch(doc(p("One two three")), 5, 8);
    const tr = new Transform(piece);
    tr.delete(4, 9);
    expect(mergePassage(tr, w)).toEqual({ result: "missing" });
  });
});

it("finds workshops overlapping a range", () => {
  const { piece } = branch(doc(p("One two three")), 5, 8);
  expect([...workshopsIn(piece, { from: 7, to: 12 })]).toEqual(["w1"]);
  expect([...workshopsIn(piece, { from: 9, to: 12 })]).toEqual([]);
});

it("compares passages by content, not by how attributes are written", () => {
  expect(samePassage({ type: "doc", content: [p("a")] }, { type: "doc", content: [{ ...p("a"), attrs: { textAlign: null } }] })).toBe(true);
});
