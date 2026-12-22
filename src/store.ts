import { create } from "zustand";
import { emit, on } from "@/lib/bus";
import type { BackupStatus, Comment, DocMeta, Library, VersionMeta, Workshop } from "@/lib/backend";

export type Scope = { type: "all" } | { type: "trash" } | { type: "folder"; id: string } | { type: "tag"; id: string };
export type Panel = "comments" | "workshops" | "history";
export interface Toast { id: number; text: string; tone?: "error"; action?: { label: string; run: () => void } }
export interface Confirm { title: string; body: string; action: string; run: () => void }

export interface OpenDoc { id: string; title: string; content: string }

/** Choices made in Settings. */
export interface Prefs {
  theme: "system" | "light" | "dark";
  typeface: "sans" | "serif";
  width: "narrow" | "medium" | "wide";
  spelling: boolean;
  wordCount: boolean;
  /** Focus mode keeps the line being written in the middle of the window. */
  centerLine: boolean;
  autoUpdate: boolean;
}
export type SettingsPanel = "appearance" | "writing" | "backup" | "updates";

interface State {
  prefs: Prefs;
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
  /** The latest look for an update that someone asked for, or that worked. */
  updateCheck: { busy: boolean; at: number | null; error: string | null };
  settings: SettingsPanel | null;
  confirm: Confirm | null;
  toasts: Toast[];
}

/** Kept between launches, and in step across windows. */
type Saved = Pick<State, "size" | "sidebar" | "prefs">;
const PREFS = "writing-desk-prefs";
const stored = (): Partial<Saved> => JSON.parse(localStorage.getItem(PREFS) ?? "{}");
const saved = stored();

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
  sidebar: saved.sidebar ?? true,
  focus: false,
  size: saved.size ?? { page: 18, focus: 22 },
  prefs: {
    theme: "system", typeface: "sans", width: "medium", spelling: true, wordCount: true, centerLine: true, autoUpdate: true,
    ...saved.prefs,
  },
  feedback: false,
  backup: null,
  update: null,
  updateCheck: { busy: false, at: null, error: null },
  settings: null,
  confirm: null,
  toasts: [],
}));

const me = crypto.randomUUID();
let fromElsewhere = false;
useDesk.subscribe((s, before) => {
  if (fromElsewhere) return;
  // Only what changed here: another window may have changed the rest.
  const changed: Partial<Saved> = {
    ...(s.size !== before.size && { size: s.size }), ...(s.sidebar !== before.sidebar && { sidebar: s.sidebar }), ...(s.prefs !== before.prefs && { prefs: s.prefs }),
  };
  if (!Object.keys(changed).length) return;
  localStorage.setItem(PREFS, JSON.stringify({ ...stored(), ...changed }));
  void emit("prefs:changed", { from: me, changed });
});
on("prefs:changed", ({ from, changed }) => {
  if (from === me) return;
  fromElsewhere = true;
  useDesk.setState(changed);
  fromElsewhere = false;
});

export const set = useDesk.setState;
export const get = useDesk.getState;
export const setPref = <K extends keyof Prefs>(key: K, value: Prefs[K]) => set((s) => ({ prefs: { ...s.prefs, [key]: value } }));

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
