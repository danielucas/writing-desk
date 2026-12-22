/**
 * Stand-in for the Rust backend when the UI runs in a plain browser (`pnpm dev`).
 * For development only: it keeps everything in localStorage. The real rules live in src-tauri/src/db.rs.
 */
import type { Backend, Comment, DocMeta, Folder, Tag, VersionMeta, Workshop } from "./types";

type StoredDoc = Omit<DocMeta, "excerpt"> & { content: string; text: string };
type StoredVersion = VersionMeta & { documentId: string; content: string };
interface Data {
  folders: Folder[]; tags: Tag[]; docs: StoredDoc[]; versions: StoredVersion[];
  comments: Comment[]; workshops: Omit<Workshop, "documentTitle">[]; images: Record<string, string>;
}

const KEY = "writing-desk-dev";
const BACKUP = `${KEY}-backup`;
const empty: Data = { folders: [], tags: [], docs: [], versions: [], comments: [], workshops: [], images: {} };
const read = (): Data => ({ ...structuredClone(empty), ...JSON.parse(localStorage.getItem(KEY) ?? "{}") });

function write<T>(fn: (d: Data) => T): Promise<T> {
  const d = read();
  const out = fn(d);
  localStorage.setItem(KEY, JSON.stringify(d));
  return Promise.resolve(out);
}

function find<T extends { id: string | number }>(list: T[], id: T["id"]): T {
  const hit = list.find((x) => x.id === id);
  if (!hit) throw new Error(`Not found: ${id}`);
  return hit;
}

const meta = ({ content: _c, text, ...m }: StoredDoc): DocMeta => ({ ...m, excerpt: text.slice(0, 240) });
const versionMeta = ({ content: _c, documentId: _d, ...m }: StoredVersion): VersionMeta => m;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

function put<T extends { id: string }>(list: T[], item: T) {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) list.push(item);
  else list[i] = item;
}

function snapshot(d: Data, documentId: string, kind: VersionMeta["kind"], label?: string): boolean {
  const doc = find(d.docs, documentId);
  const last = d.versions.filter((v) => v.documentId === documentId).at(-1);
  if (!label && (last ? last.content === doc.content && last.title === doc.title : !doc.title && !doc.text)) return false;
  d.versions.push({
    id: (d.versions.at(-1)?.id ?? 0) + 1, documentId, createdAt: Date.now(), kind, label: label ?? null,
    title: doc.title, content: doc.content, wordCount: doc.wordCount,
  });
  return true;
}

export const browserBackend: Backend = {
  async library() {
    const d = read();
    return {
      folders: d.folders.sort(byName), tags: d.tags.sort(byName),
      documents: d.docs.map(meta).sort((a, b) => b.updatedAt - a.updatedAt),
    };
  },
  async search(query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return read().docs.filter((x) => words.every((w) => `${x.title} ${x.text}`.toLowerCase().includes(w))).map((x) => x.id);
  },
  createDocument: ({ id, content, folderId, tagId }) => write((d) => {
    const t = Date.now();
    const doc: StoredDoc = {
      id, content, folderId, title: "", text: "", wordCount: 0, tagIds: tagId ? [tagId] : [],
      createdAt: t, updatedAt: t, trashedAt: null,
    };
    d.docs.push(doc);
    return meta(doc);
  }),
  async getDocument(id) {
    const doc = find(read().docs, id);
    return { meta: meta(doc), content: doc.content };
  },
  saveDocument: ({ id, ...rest }) => write((d) => {
    const doc = find(d.docs, id);
    if (doc.text.length > 400 && rest.text.length < doc.text.length * 0.75) snapshot(d, id, "auto");
    Object.assign(doc, rest, { updatedAt: Date.now() });
    const last = d.versions.filter((v) => v.documentId === id).at(-1);
    if (Date.now() - (last?.createdAt ?? doc.createdAt) > 600_000) snapshot(d, id, "auto");
    return meta(doc);
  }),
  moveDocument: (id, folderId) => write((d) => { find(d.docs, id).folderId = folderId; }),
  tagDocument: (id, tagId, on) => write((d) => {
    const doc = find(d.docs, id);
    doc.tagIds = doc.tagIds.filter((t) => t !== tagId).concat(on ? tagId : []);
  }),
  trashDocument: (id, trashed) => write((d) => { find(d.docs, id).trashedAt = trashed ? Date.now() : null; }),
  deleteDocument: (id) => write((d) => { d.docs = d.docs.filter((x) => x.id !== id || !x.trashedAt); }),
  saveFolder: (f) => write((d) => put(d.folders, f)),
  deleteFolder: (id) => write((d) => {
    const { parentId } = find(d.folders, id);
    for (const x of d.docs) if (x.folderId === id) x.folderId = parentId;
    for (const x of d.folders) if (x.parentId === id) x.parentId = parentId;
    d.folders = d.folders.filter((x) => x.id !== id);
  }),
  saveTag: (t) => write((d) => put(d.tags, t)),
  deleteTag: (id) => write((d) => {
    d.tags = d.tags.filter((x) => x.id !== id);
    for (const x of d.docs) x.tagIds = x.tagIds.filter((t) => t !== id);
  }),
  addVersion: (id, kind, label) => write((d) => snapshot(d, id, kind, label)),
  async versions(id) { return read().versions.filter((v) => v.documentId === id).reverse().map(versionMeta); },
  async version(id) {
    const v = find(read().versions, id);
    return { meta: versionMeta(v), content: v.content };
  },
  labelVersion: (id, label) => write((d) => { find(d.versions, id).label = label; }),
  async comments(id) { return read().comments.filter((c) => c.documentId === id); },
  addComment: (a) => write((d) => {
    const t = Date.now();
    d.comments.push({ ...a, createdAt: t, updatedAt: t, resolvedAt: null });
  }),
  editComment: (id, body) => write((d) => { Object.assign(find(d.comments, id), { body, updatedAt: Date.now() }); }),
  resolveComment: (id, on) => write((d) => { find(d.comments, id).resolvedAt = on ? Date.now() : null; }),
  deleteComment: (id) => write((d) => { d.comments = d.comments.filter((c) => c.id !== id && c.parentId !== id); }),
  async workshops(id) {
    const d = read();
    return d.workshops.filter((w) => w.documentId === id).reverse().map((w) => ({ ...w, documentTitle: find(d.docs, id).title }));
  },
  async workshop(id) {
    const d = read();
    const w = find(d.workshops, id);
    return { ...w, documentTitle: find(d.docs, w.documentId).title };
  },
  createWorkshop: (a) => write((d) => {
    const t = Date.now();
    d.workshops.push({ ...a, content: a.base, status: "open", createdAt: t, updatedAt: t });
  }),
  saveWorkshop: (id, content) => write((d) => { Object.assign(find(d.workshops, id), { content, updatedAt: Date.now() }); }),
  setWorkshopStatus: (id, status) => write((d) => { Object.assign(find(d.workshops, id), { status, updatedAt: Date.now() }); }),
  async saveImage(file) {
    const url = await new Promise<string>((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = () => no(r.error);
      r.readAsDataURL(file);
    });
    const name = `${crypto.randomUUID()}.png`;
    await write((d) => { d.images[name] = url; });
    return name;
  },
  imageUrl: (name) => read().images[name] ?? "",
  async fileFeedback() { throw new Error("Issues can only be filed from the Mac app, not the browser preview."); },
  // Pretends, so the dialog can be worked on here.
  async backupStatus() { return JSON.parse(localStorage.getItem(BACKUP) ?? '{"folder":null,"lastAt":null,"error":null}'); },
  async chooseBackup(folder) { localStorage.setItem(BACKUP, JSON.stringify({ folder, lastAt: folder && Date.now(), error: null })); },
  async backupNow() { await browserBackend.chooseBackup((await browserBackend.backupStatus()).folder); },
  async snapshots() { return ["2026-12-22 07h.sqlite.gz", "2026-12-21 16h.sqlite.gz", "2026-11-30 21h.sqlite.gz"]; },
  async restoreSnapshot() { throw new Error("Only the Mac app can restore a backup."); },
  async showBackup() {},
};
