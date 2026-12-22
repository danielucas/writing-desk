/** Everything the main window can do. Components call these; nothing here renders. */
import { getSchema, type Editor } from "@tiptap/core";
import { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { Transform } from "@tiptap/pm/transform";
import {
  addCommentAnchor, commentRanges, draftRange, removeCommentAnchor, setDraft, type Range,
} from "@/editor/anchors";
import { EMPTY_DOC, extensions } from "@/editor/extensions";
import { anchorPassage, mergePassage, passageDoc, passageFromSelection, releasePassage, workshopsIn } from "@/editor/passage";
import { api, type Folder, type Tag } from "@/lib/backend";
import { emit, type BusEvents } from "@/lib/bus";
import { plainText } from "@/lib/text";
import { message } from "@/lib/utils";
import { focusWindow, openWorkshopWindow } from "@/lib/windows";
import { get, patchMeta, set, titleOf, toast, type Scope } from "@/store";

let editor: Editor | null = null;
export const setEditor = (e: Editor | null) => { editor = e; };
export const getEditor = () => editor;

const fail = (what: string) => (e: unknown) => toast(`${what}: ${message(e)}`, { tone: "error" });

/* ── saving ── */

let dirty = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let saving: Promise<void> = Promise.resolve();

export function touch(): void {
  dirty = true;
  if (get().save === "saved") set({ save: "saving" });
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), 300);
}

export function flush(): Promise<void> {
  clearTimeout(timer);
  saving = saving.then(async () => {
    const { doc } = get();
    if (!dirty || !doc || !editor) return;
    dirty = false;
    try {
      const content = JSON.stringify(editor.getJSON());
      patchMeta(await api.saveDocument({ id: doc.id, title: doc.title, content, ...plainText(editor.state.doc) }));
      if (!dirty) set({ save: "saved" });
    } catch (e) {
      dirty = true;
      if (get().save !== "error") fail("This piece couldn't be saved. Trying again")(e);
      set({ save: "error" });
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 3000);
    }
  });
  return saving;
}

/** Save everything typed so far, including during the save itself. False if it can't be saved. */
async function settle(): Promise<boolean> {
  while (dirty && editor && get().doc) {
    await flush();
    if (get().save === "error") return false;
  }
  await saving;
  return true;
}

/** Opening, closing and merging swap the document underneath the editor, so they take turns. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(fn: () => Promise<T>): Promise<T> {
  const run = turn.then(fn);
  turn = run.catch(() => undefined);
  return run;
}

/* ── opening pieces ── */

export async function loadLibrary(): Promise<void> {
  set({ library: await api.library() });
}

const CLOSED = {
  doc: null, comments: [], workshops: [], versions: [], preview: null, draft: null, activeComment: null, save: "saved" as const,
};

async function leave(): Promise<boolean> {
  const { doc } = get();
  if (!doc) return true;
  if (!(await settle())) {
    toast("This piece isn't saved yet, so it stays open.", { tone: "error" });
    return false;
  }
  await api.addVersion(doc.id, "auto").catch(fail("Couldn't keep a version"));
  return true;
}

async function open(id: string): Promise<void> {
  if (get().doc?.id === id) return;
  if (!(await leave())) return;
  const [{ meta, content }, comments, workshops] = await Promise.all([api.getDocument(id), api.comments(id), api.workshops(id)]);
  set({ ...CLOSED, doc: { id, title: meta.title, content }, comments, workshops });
  if (get().panel === "history") await loadVersions();
}

export const openDocument = (id: string) => inTurn(() => open(id)).catch(fail("Couldn't open that piece"));

export const closeDocument = () => inTurn(async () => {
  if (await leave()) set({ ...CLOSED, focus: false });
});

export async function showScope(scope: Scope): Promise<void> {
  await closeDocument();
  if (!get().doc) set({ scope, query: "", results: null });
}

export async function newDocument(): Promise<void> {
  const { scope } = get();
  try {
    const id = crypto.randomUUID();
    patchMeta(await api.createDocument({
      id, content: EMPTY_DOC,
      folderId: scope.type === "folder" ? scope.id : null,
      tagId: scope.type === "tag" ? scope.id : null,
    }));
    if (scope.type === "trash") set({ scope: { type: "all" } });
    await openDocument(id);
  } catch (e) { fail("Couldn't start a new piece")(e); }
}

export function setTitle(title: string): void {
  set((s) => ({ doc: s.doc && { ...s.doc, title } }));
  touch();
}

export async function beforeQuit(): Promise<void> {
  await inTurn(leave);
}

/** Saves every window, runs `first`, then restarts. False, with nothing done, if the open piece can't be saved. */
export async function restartAfter(first: () => Promise<void>): Promise<boolean> {
  if (!(await inTurn(leave))) return false;
  await emit("app:save", null);
  await new Promise((r) => setTimeout(r, 300));
  await first();
  await (await import("@tauri-apps/api/core")).invoke("restart");
  return true;
}

/* ── library ── */

export async function runSearch(query: string): Promise<void> {
  set({ query });
  if (!query.trim()) return set({ results: null });
  const ids = await api.search(query);
  if (get().query === query) set({ results: new Set(ids) });
}

async function change(what: string, fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    await loadLibrary();
    return true;
  } catch (e) {
    fail(what)(e);
    return false;
  }
}

export const moveDocument = (id: string, folderId: string | null) =>
  change("Couldn't move that", () => api.moveDocument(id, folderId));
export const tagDocument = (id: string, tagId: string, on: boolean) =>
  change("Couldn't change that tag", () => api.tagDocument(id, tagId, on));

export async function trashDocument(id: string): Promise<void> {
  if (get().doc?.id === id) await closeDocument();
  if (await change("Couldn't move that to the trash", () => api.trashDocument(id, true))) {
    toast("Moved to trash", { action: { label: "Undo", run: () => void restoreDocument(id) } });
  }
}
export const restoreDocument = (id: string) => change("Couldn't restore that", () => api.trashDocument(id, false));

export function deleteForever(id: string): void {
  const doc = get().library.documents.find((d) => d.id === id);
  set({
    confirm: {
      title: `Delete “${titleOf(doc?.title ?? "")}” for good?`,
      body: "Its versions, comments and workshops go too. This can't be undone.",
      action: "Delete for good",
      run: () => void inTurn(async () => {
        // Deleting also clears unused images, so what's open must be on disk first.
        if (await settle()) await change("Couldn't delete that", () => api.deleteDocument(id));
      }),
    },
  });
}

export const saveFolder = (f: Folder) => change("Couldn't save that folder", () => api.saveFolder(f));
export async function deleteFolder(f: Folder): Promise<void> {
  if (!(await change("Couldn't delete that folder", () => api.deleteFolder(f.id)))) return;
  const { scope } = get();
  if (scope.type === "folder" && scope.id === f.id) set({ scope: { type: "all" } });
  toast(`Deleted “${f.name}”. Anything inside moved up a level.`);
}
export const saveTag = (t: Tag) => change("Couldn't save that tag", () => api.saveTag(t));
export function deleteTag(t: Tag): void {
  set({
    confirm: {
      title: `Delete the tag “${t.name}”?`,
      body: "It comes off every piece that has it. The pieces themselves stay.",
      action: "Delete tag",
      run: () => void change("Couldn't delete that tag", () => api.deleteTag(t.id)).then((ok) => {
        const { scope } = get();
        if (ok && scope.type === "tag" && scope.id === t.id) set({ scope: { type: "all" } });
      }),
    },
  });
}

/** True if putting `id` inside `parent` would make a loop. */
export function wouldLoop(folders: Folder[], id: string, parent: string | null): boolean {
  for (let at = parent; at; at = folders.find((f) => f.id === at)?.parentId ?? null) if (at === id) return true;
  return false;
}

/* ── versions ── */

export async function loadVersions(): Promise<void> {
  const { doc } = get();
  if (doc) set({ versions: await api.versions(doc.id) });
}

export async function saveVersion(): Promise<void> {
  const { doc } = get();
  if (!doc || !(await settle())) return;
  try {
    toast((await api.addVersion(doc.id, "manual")) ? "Version saved" : "Nothing has changed since the last version");
    await loadVersions();
  } catch (e) { fail("Couldn't save a version")(e); }
}

export async function previewVersion(id: number): Promise<void> {
  try { set({ preview: await api.version(id), focus: false }); }
  catch (e) { fail("Couldn't open that version")(e); }
}

export async function labelVersion(id: number, label: string): Promise<void> {
  await api.labelVersion(id, label.trim() || null).catch(fail("Couldn't name that version"));
  await loadVersions();
}

export const restoreVersion = () => inTurn(async () => {
  const { doc, preview } = get();
  if (!doc || !preview || !editor || !(await settle())) return;
  await api.addVersion(doc.id, "before-restore");
  editor.commands.setContent(JSON.parse(preview.content), { emitUpdate: true });
  set({ preview: null });
  setTitle(preview.meta.title);
  await flush();
  await loadVersions();
  toast("Version restored. What you had is kept in the history.");
}).catch(fail("Couldn't restore that version"));

/* ── comments ── */

const loadComments = async () => {
  const { doc } = get();
  if (doc) set({ comments: await api.comments(doc.id) });
};

export function startComment(): void {
  if (!editor || !get().doc) return;
  const { selection, doc } = editor.state;
  if (selection.empty) return toast("Select some text to comment on");
  if (selection instanceof NodeSelection && selection.node.attrs.commentId) {
    return set({ panel: "comments", activeComment: selection.node.attrs.commentId });
  }
  const { from, to } = selection;
  const quote = doc.textBetween(from, to, " ").trim() || "Image";
  editor.view.dispatch(setDraft(editor.state.tr, { from, to }));
  set({ panel: "comments", draft: { quote }, activeComment: null });
}

export function cancelComment(): void {
  if (editor) editor.view.dispatch(setDraft(editor.state.tr, null));
  set({ draft: null });
}

export async function submitComment(body: string): Promise<void> {
  const { doc, draft } = get();
  const range = editor && draftRange(editor.state);
  if (!doc || !draft || !editor) return;
  if (!range) { cancelComment(); return toast("The text you were commenting on was deleted", { tone: "error" }); }
  const id = crypto.randomUUID();
  try {
    await api.addComment({ id, documentId: doc.id, parentId: null, body, quote: draft.quote.slice(0, 400) });
    const now = draftRange(editor.state) ?? range;
    editor.view.dispatch(setDraft(addCommentAnchor(editor.state.tr, now, id), null));
    set({ draft: null, activeComment: id });
    await loadComments();
  } catch (e) { fail("Couldn't add that comment")(e); }
}

export async function reply(parentId: string, body: string): Promise<void> {
  const { doc } = get();
  if (!doc) return;
  await api.addComment({ id: crypto.randomUUID(), documentId: doc.id, parentId, body, quote: "" }).catch(fail("Couldn't add that reply"));
  await loadComments();
}
export async function editComment(id: string, body: string): Promise<void> {
  await api.editComment(id, body).catch(fail("Couldn't change that comment"));
  await loadComments();
}
export async function resolveComment(id: string, resolved: boolean): Promise<void> {
  await api.resolveComment(id, resolved).catch(fail("Couldn't resolve that comment"));
  if (resolved && get().activeComment === id) set({ activeComment: null });
  await loadComments();
}
export async function deleteComment(id: string): Promise<void> {
  try {
    await api.deleteComment(id);
    if (editor && commentRanges(editor.state.doc).has(id)) editor.view.dispatch(removeCommentAnchor(editor.state.tr, id));
    await loadComments();
  } catch (e) { fail("Couldn't delete that comment")(e); }
}

export function showComment(id: string): void {
  set({ activeComment: id });
  const range = editor && commentRanges(editor.state.doc).get(id);
  if (range) scrollTo(range);
}

export function scrollTo({ from }: Range): void {
  if (!editor) return;
  const at = editor.view.domAtPos(Math.min(from + 1, editor.state.doc.content.size));
  const el = at.node instanceof Element ? at.node : at.node.parentElement;
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
}

/* ── workshops ── */

export async function loadWorkshops(): Promise<void> {
  const { doc } = get();
  if (doc) set({ workshops: await api.workshops(doc.id) });
}

export async function startWorkshop(): Promise<void> {
  const { doc, workshops } = get();
  if (!editor || !doc) return;
  const passage = passageFromSelection(editor.state.doc, editor.state.selection);
  if (!passage) return toast("Select a passage to workshop");
  const touching = workshopsIn(editor.state.doc, passage);
  const existing = workshops.find((w) => w.status === "open" && touching.has(w.id));
  if (existing) {
    toast("That passage is already in a workshop, so here it is");
    return openWorkshop(existing.id);
  }
  const id = crypto.randomUUID();
  const base = passageDoc(editor.state.doc, passage);
  const excerpt = editor.state.doc.textBetween(passage.from, passage.to, " ").trim().slice(0, 200) || "Image";
  try {
    // Anchor before anything awaits, while the positions are still true.
    const tr = editor.state.tr;
    anchorPassage(tr, passage, id);
    editor.view.dispatch(tr.setMeta("addToHistory", false));
    await api.createWorkshop({ id, documentId: doc.id, mode: passage.mode, base: JSON.stringify(base), excerpt });
    await flush();
    await loadWorkshops();
    await openWorkshop(id);
  } catch (e) { fail("Couldn't open a workshop")(e); }
}

export const openWorkshop = (id: string) => openWorkshopWindow(id).catch(fail("Couldn't open that workshop"));

/** Runs an edit on a piece whether or not it's the one open. */
async function editPiece<T>(documentId: string, edit: (tr: Transform) => T): Promise<T> {
  if (get().doc?.id === documentId && editor) {
    const tr = editor.state.tr;
    const out = edit(tr);
    if (tr.docChanged) editor.view.dispatch(tr);
    await flush();
    return out;
  }
  const { meta, content } = await api.getDocument(documentId);
  const tr = new Transform(PMNode.fromJSON(getSchema(extensions()), JSON.parse(content)));
  const out = edit(tr);
  if (tr.docChanged) {
    tr.doc.check();
    patchMeta(await api.saveDocument({ id: documentId, title: meta.title, content: JSON.stringify(tr.doc.toJSON()), ...plainText(tr.doc) }));
  }
  return out;
}

/** The workshop window asks; only this window ever changes a piece. */
export const mergeWorkshop = ({ id, force }: BusEvents["workshop:merge"]) => inTurn(async () => {
  try {
    const w = await api.workshop(id);
    if (w.status !== "open") throw new Error("This workshop is already closed");
    if (!(await settle())) throw new Error("The piece itself couldn't be saved");
    // Look before touching anything, so a conflict leaves no trace.
    let check = await editPiece(w.documentId, (tr) => mergePassage(new Transform(tr.doc), w, force));
    if (check.result === "merged") {
      await api.addVersion(w.documentId, "before-merge");
      check = await editPiece(w.documentId, (tr) => mergePassage(tr, w, force));
    }
    if (check.result === "conflict") return void emit("workshop:merge-result", { id, result: "conflict", current: JSON.stringify(check.current) });
    if (check.result === "missing") return void emit("workshop:merge-result", { id, result: "missing" });
    await api.setWorkshopStatus(id, "merged");
    await emit("workshop:merge-result", { id, result: "merged" });
    if (get().doc?.id !== w.documentId) await open(w.documentId);
    set({ preview: null });
    await loadWorkshops();
    await focusWindow();
    toast("Merged back into the piece. The earlier text is in the history.");
    flash({ from: check.from, to: check.to });
  } catch (e) {
    await emit("workshop:merge-result", { id, result: "error", message: message(e) });
  }
});

function flash(range: Range): void {
  setTimeout(() => {
    if (!editor || range.to > editor.state.doc.content.size || get().draft) return;
    editor.view.dispatch(setDraft(editor.state.tr, range));
    scrollTo(range);
    setTimeout(() => { if (editor && !get().draft) editor.view.dispatch(setDraft(editor.state.tr, null)); }, 2600);
  }, 80);
}

export const discardWorkshop = (id: string) => inTurn(async () => {
  const w = await api.workshop(id);
  await api.setWorkshopStatus(id, "discarded");
  await editPiece(w.documentId, (tr) => {
    releasePassage(tr, id);
    if ("setMeta" in tr) (tr as Editor["state"]["tr"]).setMeta("addToHistory", false);
  });
  await emit("workshop:changed", { id });
  await loadWorkshops();
}).catch(fail("Couldn't discard that workshop"));

/* ── view ── */

export const SIZES = { min: 14, max: 44, page: 18, focus: 22 };
/** Null goes back to the default. */
export function resize(key: "page" | "focus", by: number | null): void {
  set((s) => ({ size: { ...s.size, [key]: by === null ? SIZES[key] : Math.min(SIZES.max, Math.max(SIZES.min, s.size[key] + by)) } }));
}
export const zoom = (by: number | null) => resize(get().focus ? "focus" : "page", by);

export function setFocus(on: boolean): void {
  if (on && !get().doc) return toast("Open a piece first to focus on it");
  set({ focus: on, ...(on ? { panel: null, preview: null } : {}) });
  if (!editor) return;
  const { state, view } = editor;
  if (on && state.selection instanceof TextSelection) view.focus();
}
