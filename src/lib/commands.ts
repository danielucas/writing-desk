/** App-wide commands. In the Mac app the menu bar owns the shortcuts; in a browser this file does. */
import { isTauri } from "./env";

export type Command =
  | "new" | "search" | "save-version" | "footnote" | "comment" | "workshop"
  | "focus" | "sidebar" | "zoom-in" | "zoom-out" | "zoom-reset" | "feedback" | "settings" | "backup" | "update";

const KEYS: Record<string, Command> = {
  k: "search", s: "save-version", "\\": "sidebar", "=": "zoom-in", "-": "zoom-out", "0": "zoom-reset", ",": "settings",
  "shift+n": "footnote", "shift+m": "comment", "shift+e": "workshop", "shift+f": "focus", "shift+b": "feedback",
};

export function onCommand(fn: (c: Command) => void): () => void {
  if (isTauri) {
    const off = import("@tauri-apps/api/webviewWindow").then(({ getCurrentWebviewWindow }) =>
      getCurrentWebviewWindow().listen<Command>("menu", (e) => fn(e.payload)));
    return () => void off.then((f) => f());
  }
  const handler = (e: KeyboardEvent) => {
    if (!e.metaKey && !e.ctrlKey) return;
    const command = KEYS[(e.shiftKey ? "shift+" : "") + e.key.toLowerCase()];
    if (!command) return;
    e.preventDefault();
    fn(command);
  };
  window.addEventListener("keydown", handler, true);
  return () => window.removeEventListener("keydown", handler, true);
}

/** Runs before the app quits; the app waits briefly for it. */
export function onQuit(fn: () => Promise<void>): () => void {
  if (!isTauri) return () => undefined;
  const off = import("@tauri-apps/api/event").then(({ listen }) => listen("app:quit", () => void fn()));
  return () => void off.then((f) => f());
}
