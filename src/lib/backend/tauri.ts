import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import type { Backend } from "./types";

const EXTENSIONS: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
  "image/avif": "avif", "image/heic": "heic", "image/tiff": "tiff", "image/bmp": "bmp",
};

let imageDir = "";

/** Must finish before the first document renders, so image URLs can be built synchronously. */
export async function prepare(): Promise<void> {
  imageDir = await invoke<string>("image_dir");
}

export const tauriBackend: Backend = {
  library: () => invoke("library"),
  search: (query) => invoke("search", { query }),
  createDocument: (a) => invoke("create_document", a),
  getDocument: (id) => invoke("get_document", { id }),
  saveDocument: (a) => invoke("save_document", a),
  moveDocument: (id, folderId) => invoke("move_document", { id, folderId }),
  tagDocument: (id, tagId, on) => invoke("tag_document", { id, tagId, on }),
  trashDocument: (id, trashed) => invoke("trash_document", { id, trashed }),
  deleteDocument: (id) => invoke("delete_document", { id }),
  saveFolder: (f) => invoke("save_folder", { ...f }),
  deleteFolder: (id) => invoke("delete_folder", { id }),
  saveTag: (t) => invoke("save_tag", { ...t }),
  deleteTag: (id) => invoke("delete_tag", { id }),
  addVersion: (documentId, kind, label) => invoke("add_version", { documentId, kind, label: label ?? null }),
  versions: (documentId) => invoke("versions", { documentId }),
  version: (id) => invoke("version", { id }),
  labelVersion: (id, label) => invoke("label_version", { id, label }),
  comments: (documentId) => invoke("comments", { documentId }),
  addComment: (a) => invoke("add_comment", a),
  editComment: (id, body) => invoke("edit_comment", { id, body }),
  resolveComment: (id, resolved) => invoke("resolve_comment", { id, resolved }),
  deleteComment: (id) => invoke("delete_comment", { id }),
  workshops: (documentId) => invoke("workshops", { documentId }),
  workshop: (id) => invoke("workshop", { id }),
  createWorkshop: (a) => invoke("create_workshop", a),
  saveWorkshop: (id, content) => invoke("save_workshop", { id, content }),
  setWorkshopStatus: (id, status) => invoke("set_workshop_status", { id, status }),
  async saveImage(file) {
    const ext = EXTENSIONS[file.type];
    if (!ext) throw new Error("That image type isn't supported");
    const name = `${crypto.randomUUID()}.${ext}`;
    await invoke("save_image", new Uint8Array(await file.arrayBuffer()), { headers: { "x-name": name } });
    return name;
  },
  imageUrl: (name) => convertFileSrc(`${imageDir}/${name}`),
  fileFeedback: (a) => invoke("file_feedback", a),
  backupStatus: () => invoke("backup_status"),
  chooseBackup: (folder) => invoke("choose_backup", { folder }),
  backupNow: () => invoke("backup_now"),
  snapshots: () => invoke("snapshots"),
  restoreSnapshot: (name) => invoke("restore_snapshot", { name }),
  showBackup: () => invoke("show_backup"),
};
