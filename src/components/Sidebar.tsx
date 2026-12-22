import { ArrowDownToLine, ChevronRight, CloudAlert, CloudCheck, CloudUpload, Folder as FolderIcon, FolderPlus, Lightbulb, Library as LibraryIcon, MoreHorizontal, Palette, Pencil, Plus, Settings, SquarePen, Trash2 } from "lucide-react";
import { useState, type DragEvent, type ReactNode } from "react";
import { deleteFolder, deleteTag, moveDocument, newDocument, saveFolder, saveTag, showScope, tagDocument, wouldLoop } from "@/desk";
import type { Folder } from "@/lib/backend";
import { TAG_COLORS } from "@/lib/tags";
import { cn, when } from "@/lib/utils";
import { dragWindow } from "@/lib/windows";
import { get, set, useDesk, type Scope } from "@/store";
import { Dot, nextColor } from "./pieces";
import { Button, IconButton, Menu, MenuContent, MenuItem, MenuLine, MenuSub, MenuSubContent, MenuSubTrigger, MenuTrigger } from "./ui";

export const DRAG_DOC = "application/x-desk-piece";
const DRAG_FOLDER = "application/x-desk-folder";

type Editing = { kind: "folder" | "tag"; id: string; isNew?: boolean; parentId?: string | null } | null;

export function Sidebar() {
  const { folders, tags, documents } = useDesk((s) => s.library);
  const scope = useDesk((s) => s.scope);
  const inDoc = useDesk((s) => !!s.doc);
  const update = useDesk((s) => s.update);
  const backup = useDesk((s) => s.backup);
  const [editing, setEditing] = useState<Editing>(null);
  const [closed, setClosed] = useState<Set<string>>(new Set());

  const live = documents.filter((d) => !d.trashedAt);
  const trashed = documents.length - live.length;
  const active = (s: Scope) => s.type === scope.type && ("id" in s ? s.id === (scope as { id?: string }).id : true);
  const done = () => setEditing(null);

  const addFolder = (parentId: string | null) => {
    if (parentId) setClosed((c) => new Set([...c].filter((x) => x !== parentId)));
    setEditing({ kind: "folder", id: crypto.randomUUID(), isNew: true, parentId });
  };

  const dropOnFolder = (e: DragEvent, parentId: string | null) => {
    const doc = e.dataTransfer.getData(DRAG_DOC);
    const id = e.dataTransfer.getData(DRAG_FOLDER);
    if (doc) return void moveDocument(doc, parentId);
    const f = folders.find((x) => x.id === id);
    if (f && f.parentId !== parentId && !wouldLoop(folders, f.id, parentId)) void saveFolder({ ...f, parentId });
  };

  const newFolderRow = (parentId: string | null, depth: number) =>
    editing?.isNew && editing.kind === "folder" && editing.parentId === parentId && (
      <NameField key="new" depth={depth} icon={<FolderIcon />} label="Folder name" onDone={(name) => { if (name) void saveFolder({ id: editing.id, name, parentId }); done(); }} />
    );

  const renderFolders = (parentId: string | null, depth: number): ReactNode => (
    <>
      {folders.filter((f) => f.parentId === parentId).map((f) => {
        const hasKids = folders.some((x) => x.parentId === f.id);
        const isOpen = !closed.has(f.id);
        if (editing?.id === f.id) {
          return <NameField key={f.id} depth={depth} icon={<FolderIcon />} label="Folder name" initial={f.name} onDone={(name) => { if (name && name !== f.name) void saveFolder({ ...f, name }); done(); }} />;
        }
        return (
          <div key={f.id}>
            <Row
              depth={depth} on={active({ type: "folder", id: f.id })} quiet={inDoc} label={f.name} count={live.filter((d) => d.folderId === f.id).length}
              icon={<FolderIcon />} onClick={() => void showScope({ type: "folder", id: f.id })} onRename={() => setEditing({ kind: "folder", id: f.id })}
              accepts={[DRAG_DOC, DRAG_FOLDER]} onDropped={(e) => dropOnFolder(e, f.id)}
              onDragStart={(e) => e.dataTransfer.setData(DRAG_FOLDER, f.id)}
              toggle={hasKids ? { open: isOpen, flip: () => setClosed((c) => { const n = new Set(c); if (!n.delete(f.id)) n.add(f.id); return n; }) } : undefined}
              menu={<FolderMenu folder={f} onRename={() => setEditing({ kind: "folder", id: f.id })} onAdd={() => addFolder(f.id)} />}
            />
            {isOpen && renderFolders(f.id, depth + 1)}
          </div>
        );
      })}
      {newFolderRow(parentId, depth)}
    </>
  );

  return (
    <nav aria-label="Library" className="flex h-full w-60 shrink-0 flex-col border-r border-line bg-side" onMouseDown={dragWindow}>
      <div className="h-13 shrink-0" />
      <div className="px-3 pb-3">
        <Button variant="outline" className="h-9 w-full justify-start" onClick={() => void newDocument()}>
          <SquarePen /> New piece <span className="ml-auto text-xs font-normal text-ink-3">⌘N</span>
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <Row
          on={active({ type: "all" })} quiet={inDoc} label="All writing" count={live.length} icon={<LibraryIcon />} onClick={() => void showScope({ type: "all" })}
          accepts={[DRAG_FOLDER]} onDropped={(e) => dropOnFolder(e, null)}
        />
        <Heading label="Folders" add="New folder" onAdd={() => addFolder(null)} />
        {renderFolders(null, 0)}
        {!folders.length && !editing && <Hint>Make a folder, then drag pieces into it.</Hint>}

        <Heading label="Tags" add="New tag" onAdd={() => setEditing({ kind: "tag", id: crypto.randomUUID(), isNew: true })} />
        {tags.map((t) => editing?.id === t.id ? (
          <NameField key={t.id} icon={<Dot color={t.color} className="mx-1 size-2.5" />} label="Tag name" initial={t.name} onDone={(name) => { if (name && name !== t.name) void saveTag({ ...t, name }); done(); }} />
        ) : (
          <Row
            key={t.id} on={active({ type: "tag", id: t.id })} quiet={inDoc} label={t.name} count={live.filter((d) => d.tagIds.includes(t.id)).length}
            icon={<Dot color={t.color} className="mx-1 size-2.5" />} onClick={() => void showScope({ type: "tag", id: t.id })} onRename={() => setEditing({ kind: "tag", id: t.id })}
            accepts={[DRAG_DOC]} onDropped={(e) => void tagDocument(e.dataTransfer.getData(DRAG_DOC), t.id, true)}
            menu={(
              <>
                <MenuItem onSelect={() => setEditing({ kind: "tag", id: t.id })}><Pencil /> Rename</MenuItem>
                <MenuSub>
                  <MenuSubTrigger><Palette /> Color</MenuSubTrigger>
                  <MenuSubContent>
                    {Object.keys(TAG_COLORS).map((c) => <MenuItem key={c} className="capitalize" onSelect={() => void saveTag({ ...t, color: c })}><Dot color={c} className="size-3" /> {c}</MenuItem>)}
                  </MenuSubContent>
                </MenuSub>
                <MenuLine />
                <MenuItem danger onSelect={() => deleteTag(t)}><Trash2 /> Delete…</MenuItem>
              </>
            )}
          />
        ))}
        {editing?.isNew && editing.kind === "tag" && (
          <NameField icon={<Dot color={nextColor(tags)} className="mx-1 size-2.5" />} label="Tag name" onDone={(name) => { if (name) void saveTag({ id: editing.id, name, color: nextColor(get().library.tags) }); done(); }} />
        )}
        {!tags.length && !editing && <Hint>Tags cut across folders, like “draft” or “for Ana”.</Hint>}
      </div>
      <div className="space-y-px border-t border-line p-2">
        {update && <Row label={`Update to ${update.version}`} icon={<ArrowDownToLine className="text-accent!" />} onClick={() => set({ settings: "updates" })} />}
        <Row on={active({ type: "trash" })} quiet={inDoc} label="Trash" count={trashed} icon={<Trash2 />} onClick={() => void showScope({ type: "trash" })} />
        <Row label="Log a bug or idea" icon={<Lightbulb />} onClick={() => set({ feedback: true })} />
        {backup && (
          <Row
            label={backup.error ? "Backup isn't working" : !backup.folder ? "Set up backup" : backup.lastAt ? `Backed up ${when(backup.lastAt)}` : "Backup is on"}
            icon={backup.error ? <CloudAlert className="text-danger!" /> : backup.folder ? <CloudCheck /> : <CloudUpload />} onClick={() => set({ settings: "backup" })}
          />
        )}
        <Row label="Settings" icon={<Settings />} onClick={() => set({ settings: "appearance" })} />
      </div>
    </nav>
  );
}

function FolderMenu({ folder, onRename, onAdd }: { folder: Folder; onRename: () => void; onAdd: () => void }) {
  return (
    <>
      <MenuItem onSelect={onRename}><Pencil /> Rename</MenuItem>
      <MenuItem onSelect={onAdd}><FolderPlus /> New folder inside</MenuItem>
      <MenuLine />
      <MenuItem danger onSelect={() => void deleteFolder(folder)}><Trash2 /> Delete folder</MenuItem>
    </>
  );
}

const Hint = ({ children }: { children: ReactNode }) => <p className="px-2 py-1 text-[12.5px] leading-snug text-ink-3">{children}</p>;

const Heading = ({ label, add, onAdd }: { label: string; add: string; onAdd: () => void }) => (
  <div className="mt-5 mb-0.5 flex items-center justify-between pl-2 text-xs font-medium text-ink-3">
    {label}
    <IconButton label={add} tipSide="right" className="h-6 min-w-6 [&_svg]:size-3.5" onClick={onAdd}><Plus /></IconButton>
  </div>
);

function Row({ depth = 0, on, quiet, label, count, icon, onClick, onRename, menu, toggle, accepts, onDropped, onDragStart }: {
  depth?: number; on?: boolean; quiet?: boolean; label: string; count?: number; icon: ReactNode; onClick: () => void; onRename?: () => void; menu?: ReactNode;
  toggle?: { open: boolean; flip: () => void }; accepts?: string[]; onDropped?: (e: DragEvent) => void; onDragStart?: (e: DragEvent) => void;
}) {
  const [over, setOver] = useState(false);
  const wants = (e: DragEvent) => accepts?.some((t) => e.dataTransfer.types.includes(t));
  return (
    <div
      className={cn("group relative flex h-8 items-center rounded-lg pr-1 transition-colors hover:bg-hover", on && !quiet && "bg-press hover:bg-press", over && "bg-accent-soft! ring-1 ring-accent")}
      style={{ paddingLeft: 8 + depth * 14 }}
      draggable={!!onDragStart} onDragStart={onDragStart}
      onDragOver={(e) => { if (wants(e)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { setOver(false); if (wants(e)) { e.preventDefault(); onDropped?.(e); } }}
    >
      {toggle && (
        <button type="button" aria-label={toggle.open ? "Collapse" : "Expand"} aria-expanded={toggle.open} className="absolute -ml-3.5 rounded p-px text-ink-3 hover:text-ink" onClick={toggle.flip}>
          <ChevronRight className={cn("size-3 transition-transform", toggle.open && "rotate-90")} />
        </button>
      )}
      <button type="button" aria-current={on || undefined} className="flex h-full min-w-0 flex-1 items-center gap-2.5 text-left text-[13.5px] [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.75] [&_svg]:text-ink-3" onClick={onClick} onDoubleClick={onRename}>
        {icon}<span className="truncate">{label}</span>
      </button>
      {!!count && <span className={cn("px-1.5 text-xs text-ink-3 tabular-nums", menu && "group-hover:hidden group-has-[[data-state=open]]:hidden")}>{count}</span>}
      {menu && (
        <Menu>
          <MenuTrigger aria-label={`Options for ${label}`} className="hidden size-6 items-center justify-center rounded-md text-ink-3 group-hover:flex hover:bg-press hover:text-ink focus-visible:flex data-[state=open]:flex">
            <MoreHorizontal className="size-4" />
          </MenuTrigger>
          <MenuContent onCloseAutoFocus={(e) => e.preventDefault()}>{menu}</MenuContent>
        </Menu>
      )}
    </div>
  );
}

function NameField({ depth = 0, icon, label, initial = "", onDone }: { depth?: number; icon: ReactNode; label: string; initial?: string; onDone: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const [ended, setEnded] = useState(false);
  const finish = (value: string) => { if (!ended) { setEnded(true); onDone(value.trim()); } };
  return (
    <div className="flex h-8 items-center gap-2.5 rounded-lg bg-raised pr-2 ring-1 ring-accent [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:stroke-[1.75] [&_svg]:text-ink-3" style={{ paddingLeft: 8 + depth * 14 }}>
      {icon}
      <input
        ref={(el) => { if (el && document.activeElement !== el && !ended) setTimeout(() => { el.focus(); el.select(); }, 0); }}
        aria-label={label} placeholder={label} value={name} onChange={(e) => setName(e.target.value)} className="w-full min-w-0 bg-transparent text-[13.5px] outline-none"
        onBlur={() => finish(name)} onKeyDown={(e) => { if (e.key === "Enter") finish(name); if (e.key === "Escape") finish(""); }}
      />
    </div>
  );
}
