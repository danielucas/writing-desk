import type { JSONContent } from "@tiptap/core";
import { Fragment, type ReactNode } from "react";

/** Read-only rendering of a footnote's text. */
export function RichInline({ nodes }: { nodes: JSONContent[] }) {
  return nodes.map((n, i) => {
    let out: ReactNode = n.type === "hardBreak" ? <br /> : n.text;
    for (const m of n.marks ?? []) {
      if (m.type === "bold") out = <strong>{out}</strong>;
      else if (m.type === "italic") out = <em>{out}</em>;
      else if (m.type === "underline") out = <u>{out}</u>;
      else if (m.type === "strike") out = <s>{out}</s>;
      else if (m.type === "link") out = <span className="text-accent underline underline-offset-2">{out}</span>;
    }
    return <Fragment key={i}>{out}</Fragment>;
  });
}
