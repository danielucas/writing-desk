import { Feather, MoreHorizontal, PanelLeft, Search, SquarePen } from "lucide-react";
import { useEffect, useRef } from "react";
import { newDocument, openDocument, runSearch } from "@/desk";
import type { DocMeta } from "@/lib/backend";
import { cn, plural, when } from "@/lib/utils";
import { dragWindow } from "@/lib/windows";
import { set, titleOf, toast, useDesk } from "@/store";
import { Dot, PieceMenuItems } from "./pieces";
import { DRAG_DOC } from "./Sidebar";
import { Button, IconButton, Menu, MenuContent, MenuTrigger } from "./ui";

export function LibraryView() {
  const { library, scope, query, results, sidebar } = useDesk();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focus = () => { input.current?.focus(); input.current?.select(); };
    window.addEventListener("desk:search", focus);
    return () => window.removeEventListener("desk:search", focus);
  }, []);

  const folder = scope.type === "folder" ? library.folders.find((f) => f.id === scope.id) : undefined;
  const tag = scope.type === "tag" ? library.tags.find((t) => t.id === scope.id) : undefined;
  const heading = folder?.name ?? tag?.name ?? (scope.type === "trash" ? "Trash" : "All writing");
  const docs = library.documents.filter((d) => {
    if (results && !results.has(d.id)) return false;
    if (scope.type === "trash") return !!d.trashedAt;
    if (d.trashedAt) return false;
    if (scope.type === "folder") return d.folderId === scope.id;
    return scope.type === "tag" ? d.tagIds.includes(scope.id) : true;
  });
  const words = docs.reduce((n, d) => n + d.wordCount, 0);

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <header className={cn("flex h-13 shrink-0 items-center gap-2 px-4", !sidebar && "pl-22")} onMouseDown={dragWindow}>
        {!sidebar && <IconButton label="Show sidebar" keys="⌘\" onClick={() => set({ sidebar: true })}><PanelLeft /></IconButton>}
        <label className="ml-auto flex h-8 w-64 items-center gap-2 rounded-lg bg-hover px-2.5 text-ink-3 focus-within:bg-press">
          <Search className="size-4 stroke-[1.75]" />
          <input
            ref={input} type="text" aria-label={`Search ${heading}`} placeholder={`Search ${scope.type === "all" ? "your writing" : heading}`} value={query}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none"
            onChange={(e) => void runSearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { void runSearch(""); e.currentTarget.blur(); } }}
          />
          {!query && <span className="text-xs">⌘K</span>}
        </label>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-10 pt-6 pb-24">
          <h1 className="flex items-center gap-3 font-serif text-[34px] leading-tight font-medium tracking-tight">
            {tag && <Dot color={tag.color} className="size-3.5" />}{heading}
          </h1>
          {docs.length > 0 && <p className="mt-1.5 text-ink-3">{plural(docs.length, "piece")}, {plural(words, "word")}</p>}
          <div className="mt-6 -mx-4">
            {docs.map((d) => <PieceRow key={d.id} doc={d} />)}
          </div>
          {!docs.length && <Empty searching={!!results} trash={scope.type === "trash"} />}
        </div>
      </div>
    </main>
  );
}

function PieceRow({ doc }: { doc: DocMeta }) {
  const { folders, tags } = useDesk((s) => s.library);
  const scope = useDesk((s) => s.scope);
  const folder = scope.type !== "folder" && folders.find((f) => f.id === doc.folderId);
  const open = () => doc.trashedAt ? toast("Restore this piece to open it") : void openDocument(doc.id);
  return (
    <article
      className="group relative rounded-xl px-4 py-4 transition-colors hover:bg-hover has-[[data-state=open]]:bg-hover" draggable={!doc.trashedAt}
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_DOC, doc.id); e.dataTransfer.effectAllowed = "move"; }}
    >
      <button type="button" className="block w-full rounded-lg pr-10 text-left after:absolute after:inset-0" onClick={open}>
        <h2 className={cn("truncate font-serif text-[21px] leading-snug font-medium tracking-tight", !doc.title.trim() && "text-ink-3")}>{titleOf(doc.title)}</h2>
        {doc.excerpt && <p className="mt-1 line-clamp-2 leading-relaxed text-ink-2">{doc.excerpt}</p>}
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink-3">
        <span>{when(doc.updatedAt)}</span>
        <span className="tabular-nums">{plural(doc.wordCount, "word")}</span>
        {folder && <span>{folder.name}</span>}
        {tags.filter((t) => doc.tagIds.includes(t.id)).map((t) => <span key={t.id} className="flex items-center gap-1.5"><Dot color={t.color} /> {t.name}</span>)}
      </div>
      <Menu>
        <MenuTrigger aria-label={`Options for ${titleOf(doc.title)}`} className="absolute top-4 right-3 z-10 flex size-7 items-center justify-center rounded-lg text-ink-3 opacity-0 group-hover:opacity-100 hover:bg-press hover:text-ink focus-visible:opacity-100 data-[state=open]:opacity-100">
          <MoreHorizontal className="size-4" />
        </MenuTrigger>
        <MenuContent align="end"><PieceMenuItems doc={doc} /></MenuContent>
      </Menu>
    </article>
  );
}

function Empty({ searching, trash }: { searching: boolean; trash: boolean }) {
  if (searching) return <p className="mt-10 text-ink-2">Nothing here matches that search.</p>;
  if (trash) return <p className="mt-10 text-ink-2">The trash is empty.</p>;
  return (
    <div className="mt-16 flex flex-col items-center text-center">
      <Feather className="size-9 stroke-[1.25] text-accent" />
      <p className="mt-4 font-serif text-xl">A clear desk</p>
      <p className="mt-1 max-w-xs text-ink-2">Start a piece and it will be kept here, saved as you type.</p>
      <Button variant="primary" className="mt-5" onClick={() => void newDocument()}><SquarePen /> New piece</Button>
    </div>
  );
}
