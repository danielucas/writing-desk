import { useEffect } from "react";
import {
  beforeQuit, closeDocument, discardWorkshop, flush, loadLibrary, loadWorkshops, mergeWorkshop, newDocument, saveVersion, setFocus, startComment, startWorkshop, zoom,
} from "@/desk";
import { surfaceDo } from "@/editor/Surface";
import { on } from "@/lib/bus";
import { onCommand, onQuit, type Command } from "@/lib/commands";
import { message } from "@/lib/utils";
import { get, set, toast, useDesk } from "@/store";
import { AnchorStyles } from "@/components/AnchorStyles";
import { DocumentView } from "@/components/DocumentView";
import { LibraryView } from "@/components/LibraryView";
import { ConfirmDialog, FeedbackDialog, Toasts } from "@/components/Overlays";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { watchBackup } from "@/backup";
import { checkForUpdate, watchForUpdates } from "@/updates";
import { Sidebar } from "@/components/Sidebar";

const COMMANDS: Record<Command, () => void> = {
  new: () => void newDocument(),
  search: () => void closeDocument().then(() => setTimeout(() => window.dispatchEvent(new Event("desk:search")), 0)),
  "save-version": () => void saveVersion(),
  footnote: () => { if (get().doc && !get().preview) surfaceDo("footnote"); },
  comment: startComment,
  workshop: () => void startWorkshop(),
  focus: () => setFocus(!get().focus),
  sidebar: () => set({ sidebar: !get().sidebar }),
  "zoom-in": () => zoom(1),
  "zoom-out": () => zoom(-1),
  "zoom-reset": () => zoom(null),
  feedback: () => set({ feedback: true }),
  settings: () => set((s) => ({ settings: s.settings ?? "appearance" })),
  backup: () => set({ settings: "backup" }),
  update: () => void checkForUpdate(),
};

export function App() {
  const { doc, sidebar, focus } = useDesk();

  useEffect(() => {
    loadLibrary().catch((e) => toast(`Couldn't open your library: ${message(e)}`, { tone: "error" }));
    const save = () => void flush();
    // Look for something in front before it gets the key and closes. `defaultPrevented` is no help:
    // ProseMirror prevents every Escape, used or not.
    let covered = false;
    const look = () => { covered = !!document.querySelector('[role="dialog"], [role="menu"]'); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || covered) return;
      if (get().preview) set({ preview: null });
      else if (get().focus) setFocus(false);
    };
    window.addEventListener("blur", save);
    document.addEventListener("visibilitychange", save);
    window.addEventListener("keydown", look, true);
    window.addEventListener("keydown", onKey);
    const off = [
      onCommand((c) => COMMANDS[c]?.()),
      onQuit(async () => {
        await beforeQuit();
        // Give workshop windows, which save on the same signal, a moment too.
        await new Promise((r) => setTimeout(r, 150));
        await (await import("@tauri-apps/api/core")).invoke("quit");
      }),
      on("workshop:merge", (p) => void mergeWorkshop(p)),
      on("workshop:discard", ({ id }) => void discardWorkshop(id)),
      on("workshop:changed", () => void loadWorkshops()),
      watchBackup(),
      watchForUpdates(),
    ];
    return () => {
      window.removeEventListener("blur", save);
      document.removeEventListener("visibilitychange", save);
      window.removeEventListener("keydown", look, true);
      window.removeEventListener("keydown", onKey);
      off.forEach((f) => f());
    };
  }, []);

  return (
    <div className="flex h-full">
      {sidebar && !focus && <Sidebar />}
      {doc ? <DocumentView /> : <LibraryView />}
      <AnchorStyles />
      <FeedbackDialog place={focus ? "Focus mode" : doc ? "Editor" : "Library"} />
      <SettingsDialog />
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}
