import { useMemo } from "react";
import { diffDocs, type Block } from "@/lib/diff";
import { cn } from "@/lib/utils";

const STYLE: Record<Block["kind"], string> = {
  p: "", image: "text-center text-[0.8em] text-ink-2", rule: "text-center text-ink-3",
  h1: "font-serif text-[1.7em] font-medium leading-tight", h2: "font-serif text-[1.38em] font-medium leading-tight", h3: "font-serif text-[1.14em] font-medium",
  quote: "border-l-2 border-amber-strong pl-[1.1em] text-ink-2", bullet: "pl-[1.5em] -indent-[1em]", number: "pl-[1.5em] -indent-[1em]",
};

export function DiffView({ before, after }: { before: string; after: string }) {
  const rows = useMemo(() => diffDocs(JSON.parse(before), JSON.parse(after)), [before, after]);
  const same = rows.every((r) => r.change === "same");
  return (
    <div className="diff selectable space-y-[0.85em] leading-[1.68]">
      {same && (
        <p className="mb-6 rounded-lg bg-hover px-3 py-2 text-[13px] text-ink-2">
          {before === after ? "Nothing has changed." : "The words are the same. Only formatting is different."}
        </p>
      )}
      {rows.map((r, i) => (
        <div key={i} className={cn("whitespace-pre-wrap", STYLE[r.block.kind])}>
          {r.block.kind === "bullet" && "•  "}
          {r.block.kind === "number" && "–  "}
          {r.block.kind === "image" && "▣ "}
          {r.block.kind === "rule" && (r.change === "add" ? <ins>∗ ∗ ∗</ins> : r.change === "del" ? <del>∗ ∗ ∗</del> : "∗ ∗ ∗")}
          {r.parts.map((p, j) => p.change === "add" ? <ins key={j}>{p.text}</ins> : p.change === "del" ? <del key={j}>{p.text}</del> : <span key={j}>{p.text}</span>)}
        </div>
      ))}
    </div>
  );
}
