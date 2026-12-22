/** Menus and small parts shared by the library and the piece view. */
import { FolderInput, FolderMinus, Plus, RotateCcw, Tag as TagIcon, Trash2, X } from "lucide-react";
import { useState } from "react";
import { deleteForever, moveDocument, restoreDocument, saveTag, tagDocument, trashDocument } from "@/desk";
import type { DocMeta, Folder, Tag } from "@/lib/backend";
import { TAG_COLORS, tagColor } from "@/lib/tags";
import { useDesk } from "@/store";
import { Menu, MenuCheck, MenuContent, MenuItem, MenuLine, MenuSub, MenuSubContent, MenuSubTrigger, MenuTrigger } from "./ui";

export const Dot = ({ color, className = "size-2" }: { color: string; className?: string }) => (
  <span className={`${className} shrink-0 rounded-full`} style={{ background: tagColor(color) }} />
);

/** Folders in tree order with their depth. */
export function folderTree(folders: Folder[], parentId: string | null = null, depth = 0): { folder: Folder; depth: number }[] {
  return folders.filter((f) => f.parentId === parentId).flatMap((folder) => [{ folder, depth }, ...folderTree(folders, folder.id, depth + 1)]);
}

export function PieceMenuItems({ doc }: { doc: DocMeta }) {
  const { folders, tags } = useDesk((s) => s.library);
  if (doc.trashedAt) {
    return (
      <>
        <MenuItem onSelect={() => void restoreDocument(doc.id)}><RotateCcw /> Restore</MenuItem>
        <MenuLine />
        <MenuItem danger onSelect={() => deleteForever(doc.id)}><Trash2 /> Delete for good…</MenuItem>
      </>
    );
  }
  return (
    <>
      <MenuSub>
        <MenuSubTrigger><FolderInput /> Move to</MenuSubTrigger>
        <MenuSubContent>
          <MenuCheck checked={!doc.folderId} onSelect={() => void moveDocument(doc.id, null)}><span className="flex items-center gap-2"><FolderMinus /> No folder</span></MenuCheck>
          {folderTree(folders).map(({ folder, depth }) => (
            <MenuCheck key={folder.id} checked={doc.folderId === folder.id} onSelect={() => void moveDocument(doc.id, folder.id)}>
              <span style={{ paddingLeft: depth * 14 }}>{folder.name}</span>
            </MenuCheck>
          ))}
        </MenuSubContent>
      </MenuSub>
      <MenuSub>
        <MenuSubTrigger><TagIcon /> Tags</MenuSubTrigger>
        <MenuSubContent>
          {tags.length ? <TagChecks doc={doc} /> : <MenuItem disabled>No tags yet</MenuItem>}
        </MenuSubContent>
      </MenuSub>
      <MenuLine />
      <MenuItem danger onSelect={() => void trashDocument(doc.id)}><Trash2 /> Move to trash</MenuItem>
    </>
  );
}

function TagChecks({ doc }: { doc: DocMeta }) {
  const { tags } = useDesk((s) => s.library);
  return tags.map((t) => {
    const on = doc.tagIds.includes(t.id);
    return (
      <MenuCheck key={t.id} checked={on} onSelect={(e) => { e.preventDefault(); void tagDocument(doc.id, t.id, !on); }}>
        <span className="flex items-center gap-2"><Dot color={t.color} /> {t.name}</span>
      </MenuCheck>
    );
  });
}

export const nextColor = (tags: Tag[]) => Object.keys(TAG_COLORS)[tags.length % Object.keys(TAG_COLORS).length];

/** Tag chips under a piece's title, with a menu that can also make a new tag. */
export function TagRow({ doc }: { doc: DocMeta }) {
  const { tags } = useDesk((s) => s.library);
  const [name, setName] = useState("");
  const mine = tags.filter((t) => doc.tagIds.includes(t.id));
  const create = async () => {
    const clean = name.trim();
    if (!clean) return;
    const existing = tags.find((t) => t.name.toLowerCase() === clean.toLowerCase());
    const tag = existing ?? { id: crypto.randomUUID(), name: clean, color: nextColor(tags) };
    setName("");
    if (existing || (await saveTag(tag))) await tagDocument(doc.id, tag.id, true);
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
      {mine.map((t) => (
        <span key={t.id} className="group flex h-6 items-center gap-1.5 rounded-full bg-hover pr-1 pl-2.5 text-ink-2">
          <Dot color={t.color} /> {t.name}
          <button type="button" aria-label={`Remove tag ${t.name}`} className="rounded-full p-0.5 opacity-0 group-hover:opacity-60 hover:opacity-100! focus-visible:opacity-100" onClick={() => void tagDocument(doc.id, t.id, false)}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <Menu onOpenChange={() => setName("")}>
        <MenuTrigger className="flex h-6 items-center gap-1 rounded-full px-2 text-ink-3 hover:bg-hover hover:text-ink"><Plus className="size-3.5" /> {mine.length ? "Tag" : "Add a tag"}</MenuTrigger>
        <MenuContent>
          <input
            autoFocus aria-label="New tag" placeholder="New tag" value={name} onChange={(e) => setName(e.target.value)}
            className="mb-1 w-full rounded-lg bg-hover px-2 py-1.5 text-[13px] outline-none"
            onKeyDown={(e) => { if (e.key !== "Escape" && e.key !== "ArrowDown") e.stopPropagation(); if (e.key === "Enter") void create(); }}
          />
          <TagChecks doc={doc} />
        </MenuContent>
      </Menu>
    </div>
  );
}
