import { create } from "zustand";
import type { BackupStatus, Comment, DocMeta, Library, VersionMeta, Workshop } from "@/lib/backend";

export type Scope = { type: "all" } | { type: "trash" } | { type: "folder"; id: string } | { type: "tag"; id: string };
export type Panel = "comments" | "workshops" | "history";
export interface Toast { id: number; text: string; tone?: "error"; action?: { label: string; run: () => void } }
export interface Confirm { title: string; body: string; action: string; run: () => void }

export interface OpenDoc { id: string; title: string; content: string }

interface State {
  library: Library;
  scope: Scope;
  query: string;
  results: Set<string> | null;
  doc: OpenDoc | null;
  save: "saved" | "saving" | "error";
  comments: Comment[];
  workshops: Workshop[];
  versions: VersionMeta[];
  preview: { meta: VersionMeta; content: string } | null;
  panel: Panel | null;
  /** The passage a new comment will attach to; its range is held by the editor. */
  draft: { quote: string } | null;
  activeComment: string | null;
  sidebar: boolean;
  focus: boolean;
  size: { page: number; focus: number };
  feedback: boolean;
  backup: BackupStatus | null;
  /** A newer version than this one. `progress` runs 0 to 1 while it downloads. */
  update: { version: string; notes: string; progress: number | null } | null;
  dialog: "backup" | "update" | null;
  confirm: Confirm | null;
  toasts: Toast[];
}

const PREFS = "writing-desk-prefs";
const prefs = JSON.parse(localStorage.getItem(PREFS) ?? "{}") as Partial<Pick<State, "size" | "sidebar">>;

export const useDesk = create<State>(() => ({
  library: { folders: [], tags: [], documents: [] },
  scope: { type: "all" },
  query: "",
  results: null,
  doc: null,
  save: "saved",
  comments: [],
  workshops: [],
  versions: [],
  preview: null,
  panel: null,
  draft: null,
  activeComment: null,
  sidebar: prefs.sidebar ?? true,
  focus: false,
  size: prefs.size ?? { page: 18, focus: 22 },
  feedback: false,
  backup: null,
  update: null,
  dialog: null,
  confirm: null,
  toasts: [],
}));

useDesk.subscribe((s, before) => {
  if (s.size !== before.size || s.sidebar !== before.sidebar) {
    localStorage.setItem(PREFS, JSON.stringify({ size: s.size, sidebar: s.sidebar }));
  }
});

export const set = useDesk.setState;
export const get = useDesk.getState;

let toastId = 0;
export function toast(text: string, extra: Partial<Toast> = {}): void {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, ...extra }] }));
  setTimeout(() => dismissToast(id), extra.tone === "error" || extra.action ? 7000 : 3000);
}
export const dismissToast = (id: number) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));

export function patchMeta(meta: DocMeta): void {
  set((s) => ({
    library: {
      ...s.library,
      documents: [meta, ...s.library.documents.filter((d) => d.id !== meta.id)].sort((a, b) => b.updatedAt - a.updatedAt),
    },
  }));
}

export const titleOf = (title: string) => title.trim() || "Untitled";
