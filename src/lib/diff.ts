/** Prose diff: line up the blocks first, then compare words inside the ones that changed. */
import { diffArrays, diffWordsWithSpace } from "diff";
import type { JSONContent } from "@tiptap/core";
import { inlineText } from "./text";

export interface Block { kind: "p" | "h1" | "h2" | "h3" | "quote" | "bullet" | "number" | "image" | "rule"; text: string }
export type Part = { text: string; change?: "add" | "del" };
export interface Row { block: Block; change: "same" | "add" | "del" | "edit"; parts: Part[] }

const inline = (n: JSONContent): string =>
  (n.content ?? []).map((c) => {
    if (c.type === "footnote") return ` [note: ${inlineText(c.attrs?.note)}]`;
    return c.type === "hardBreak" ? "\n" : (c.text ?? "");
  }).join("");

export function toBlocks(json: JSONContent, within?: Block["kind"]): Block[] {
  return (json.content ?? []).flatMap((n): Block[] => {
    switch (n.type) {
      case "paragraph": return [{ kind: within ?? "p", text: inline(n) }];
      case "heading": return [{ kind: `h${n.attrs?.level ?? 1}` as Block["kind"], text: inline(n) }];
      case "figure": return [{ kind: "image", text: inline(n) || "Image" }];
      case "horizontalRule": return [{ kind: "rule", text: "" }];
      case "blockquote": return toBlocks(n, "quote");
      case "bulletList": return toBlocks(n, "bullet");
      case "orderedList": return toBlocks(n, "number");
      default: return toBlocks(n, within);
    }
  });
}

const words = (t: string) => new Set(t.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []);

function similar(a: Block, b: Block): boolean {
  const [x, y] = [words(a.text), words(b.text)];
  if (!x.size || !y.size) return false;
  return [...x].filter((w) => y.has(w)).length / Math.max(x.size, y.size) > 0.35;
}

const whole = (block: Block, change: "same" | "add" | "del"): Row => ({
  block, change, parts: [{ text: block.text, ...(change === "same" ? {} : { change }) }],
});

export function diffDocs(before: JSONContent, after: JSONContent): Row[] {
  const rows: Row[] = [];
  const [a, b] = [toBlocks(before), toBlocks(after)];
  const comparator = (x: Block, y: Block) => x.kind === y.kind && x.text === y.text;
  let removed: Block[] = [];
  let added: Block[] = [];

  const settle = () => {
    let next = 0;
    for (const old of removed) {
      const hit = added.findIndex((n, i) => i >= next && similar(old, n));
      if (hit < 0) { rows.push(whole(old, "del")); continue; }
      while (next < hit) rows.push(whole(added[next++], "add"));
      rows.push({
        block: added[hit], change: "edit",
        parts: diffWordsWithSpace(old.text, added[hit].text).map((p) =>
          p.added ? { text: p.value, change: "add" } : p.removed ? { text: p.value, change: "del" } : { text: p.value }),
      });
      next = hit + 1;
    }
    while (next < added.length) rows.push(whole(added[next++], "add"));
    removed = [];
    added = [];
  };

  for (const c of diffArrays(a, b, { comparator })) {
    if (c.removed) removed.push(...c.value);
    else if (c.added) added.push(...c.value);
    else { settle(); rows.push(...c.value.map((x) => whole(x, "same"))); }
  }
  settle();
  return rows;
}
