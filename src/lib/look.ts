/** Puts the appearance settings on the page, and keeps them there. */
import { useDesk, type Prefs } from "@/store";
import { isTauri } from "./env";

const root = document.documentElement;

function showPage({ typeface, width }: Prefs): void {
  root.dataset.typeface = typeface;
  root.dataset.width = width;
}

let settled: ReturnType<typeof setTimeout> | undefined;
/**
 * `switching` turns transitions off, so everything changes colour at once. It stays on until the window's own theme
 * has changed too, because WebKit on macOS doesn't restyle the page until then.
 */
async function showTheme(theme: Prefs["theme"]): Promise<void> {
  clearTimeout(settled);
  root.dataset.switching = "";
  root.style.colorScheme = theme === "system" ? "" : theme;
  try {
    // The window too, so menus and file pickers match.
    if (isTauri) await (await import("@tauri-apps/api/window")).getCurrentWindow().setTheme(theme === "system" ? null : theme);
  } finally {
    clearTimeout(settled);
    settled = setTimeout(() => delete root.dataset.switching, 100);
  }
}

export function applyLook(): void {
  const { prefs } = useDesk.getState();
  showPage(prefs);
  if (prefs.theme !== "system") void showTheme(prefs.theme);
  useDesk.subscribe((s, before) => {
    if (s.prefs === before.prefs) return;
    showPage(s.prefs);
    if (s.prefs.theme !== before.prefs.theme) void showTheme(s.prefs.theme);
  });
}
