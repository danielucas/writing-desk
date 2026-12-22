import { expect, it } from "vitest";
import { diffDocs } from "./diff";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (...content: object[]) => ({ type: "doc", content });
const shape = (a: object, b: object) => diffDocs(a, b).map((r) => [r.change, r.block.text]);

it("marks edited words inside a paragraph", () => {
  const [row] = diffDocs(doc(p("the old house stood still")), doc(p("the new house stood still")));
  expect(row.change).toBe("edit");
  expect(row.parts.filter((x) => x.change)).toEqual([{ text: "old", change: "del" }, { text: "new", change: "add" }]);
});

it("matches an edited paragraph past a new one before it", () => {
  expect(shape(doc(p("the house stood still all night")), doc(p("Something unrelated"), p("the house stood quiet all night"))))
    .toEqual([["add", "Something unrelated"], ["edit", "the house stood quiet all night"]]);
});

it("keeps unchanged text and shows a rewrite as remove then add", () => {
  expect(shape(doc(p("same"), p("alpha beta")), doc(p("same"), p("gamma delta"))))
    .toEqual([["same", "same"], ["del", "alpha beta"], ["add", "gamma delta"]]);
});

it("notices a changed footnote", () => {
  const f = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: "Body" }, { type: "footnote", attrs: { note: [{ type: "text", text: t }] } }] });
  expect(diffDocs(doc(f("one")), doc(f("two")))[0].change).toBe("edit");
});
