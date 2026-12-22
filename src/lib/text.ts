import type { JSONContent } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { footnotes } from "@/editor/anchors";

export const inlineText = (nodes: JSONContent[] = []): string => nodes.map((n) => n.text ?? "").join("");
export const countWords = (text: string): number => text.match(/\S+/g)?.length ?? 0;

/** Plain text for search and excerpts (footnotes last), and the word count of the body alone. */
export function plainText(doc: PMNode): { text: string; wordCount: number } {
  const body = doc.textBetween(0, doc.content.size, "\n").trim();
  const notes = footnotes(doc).map((f) => inlineText(f.note)).filter(Boolean);
  return { text: [body, ...notes].join("\n"), wordCount: countWords(body) };
}
