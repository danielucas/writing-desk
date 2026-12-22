export type Id = string;

export interface Folder { id: Id; name: string; parentId: Id | null }
export interface Tag { id: Id; name: string; color: string }

export interface DocMeta {
  id: Id;
  title: string;
  excerpt: string;
  wordCount: number;
  folderId: Id | null;
  tagIds: Id[];
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
}

export interface Library { folders: Folder[]; tags: Tag[]; documents: DocMeta[] }

export interface VersionMeta {
  id: number;
  createdAt: number;
  kind: "auto" | "manual" | "before-restore" | "before-merge";
  label: string | null;
  title: string;
  wordCount: number;
}

export interface Comment {
  id: Id;
  documentId: Id;
  parentId: Id | null;
  body: string;
  quote: string;
  createdAt: number;
  updatedAt: number;
  resolvedAt: number | null;
}

/** inline: part of one paragraph. block: one or more whole blocks. */
export type PassageMode = "inline" | "block";
export type WorkshopStatus = "open" | "merged" | "discarded";

export interface Workshop {
  id: Id;
  documentId: Id;
  documentTitle: string;
  mode: PassageMode;
  /** The passage as it was when the workshop opened (document JSON). */
  base: string;
  content: string;
  excerpt: string;
  status: WorkshopStatus;
  createdAt: number;
  updatedAt: number;
}

export type FeedbackKind = "bug" | "feature";

/** `error` is about the latest attempt; `lastAt` is the last one that worked. */
export interface BackupStatus { folder: string | null; lastAt: number | null; error: string | null }

export interface Backend {
  library(): Promise<Library>;
  search(query: string): Promise<Id[]>;
  createDocument(a: { id: Id; content: string; folderId: Id | null; tagId: Id | null }): Promise<DocMeta>;
  getDocument(id: Id): Promise<{ meta: DocMeta; content: string }>;
  saveDocument(a: { id: Id; title: string; content: string; text: string; wordCount: number }): Promise<DocMeta>;
  moveDocument(id: Id, folderId: Id | null): Promise<void>;
  tagDocument(id: Id, tagId: Id, on: boolean): Promise<void>;
  trashDocument(id: Id, trashed: boolean): Promise<void>;
  deleteDocument(id: Id): Promise<void>;
  saveFolder(folder: Folder): Promise<void>;
  deleteFolder(id: Id): Promise<void>;
  saveTag(tag: Tag): Promise<void>;
  deleteTag(id: Id): Promise<void>;
  /** Resolves false when nothing changed since the latest version. */
  addVersion(documentId: Id, kind: VersionMeta["kind"], label?: string): Promise<boolean>;
  versions(documentId: Id): Promise<VersionMeta[]>;
  version(id: number): Promise<{ meta: VersionMeta; content: string }>;
  labelVersion(id: number, label: string | null): Promise<void>;
  comments(documentId: Id): Promise<Comment[]>;
  addComment(a: { id: Id; documentId: Id; parentId: Id | null; body: string; quote: string }): Promise<void>;
  editComment(id: Id, body: string): Promise<void>;
  resolveComment(id: Id, resolved: boolean): Promise<void>;
  deleteComment(id: Id): Promise<void>;
  workshops(documentId: Id): Promise<Workshop[]>;
  workshop(id: Id): Promise<Workshop>;
  createWorkshop(a: { id: Id; documentId: Id; mode: PassageMode; base: string; excerpt: string }): Promise<void>;
  saveWorkshop(id: Id, content: string): Promise<void>;
  setWorkshopStatus(id: Id, status: WorkshopStatus): Promise<void>;
  /** Stores an image and resolves to the name to keep in the document. */
  saveImage(file: File): Promise<string>;
  imageUrl(name: string): string;
  fileFeedback(a: { kind: FeedbackKind; title: string; details: string; place: string }): Promise<string>;
  backupStatus(): Promise<BackupStatus>;
  /** Also backs up straight away. Null turns backup off. */
  chooseBackup(folder: string | null): Promise<void>;
  backupNow(): Promise<void>;
  /** Snapshot names, newest first: `2026-12-22 07h.sqlite.gz`. */
  snapshots(): Promise<string[]>;
  restoreSnapshot(name: string): Promise<void>;
  showBackup(): Promise<void>;
}
