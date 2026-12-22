import { useDesk } from "@/store";

/** Highlights only live threads and workshops. Ids are UUIDs, so they're safe inside a selector. */
export function AnchorStyles() {
  const { comments, workshops, activeComment } = useDesk();
  const rule = (attr: string, ids: string[], css: string) =>
    ids.filter((id) => /^[\w-]+$/.test(id)).map((id) => `.prose [data-${attr}="${id}"]`).join(",").concat(ids.length ? `{${css}}` : "");
  const live = comments.filter((c) => !c.parentId && !c.resolvedAt).map((c) => c.id);
  const inWorkshop = workshops.filter((w) => w.status === "open").map((w) => w.id);
  return (
    <style>
      {rule("workshop-id", inWorkshop, "background:var(--plum-soft);border-radius:3px;box-shadow:0 0 0 0.18em var(--plum-soft);cursor:pointer")}
      {rule("comment-id", live, "background:var(--amber);border-radius:2px;cursor:pointer")}
      {rule("comment-id", activeComment ? [activeComment] : [], "background:var(--amber-strong)")}
      {live.map((id) => `.prose figure[data-comment-id="${id}"]{background:none}.prose figure[data-comment-id="${id}"] img{box-shadow:0 0 0 4px var(--amber-strong)}`).join("")}
    </style>
  );
}
