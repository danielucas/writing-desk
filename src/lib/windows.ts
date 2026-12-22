import type { MouseEvent } from "react";
import { isTauri } from "./env";

const win = async () => (await import("@tauri-apps/api/window")).getCurrentWindow();

export async function openWorkshopWindow(id: string): Promise<void> {
  const url = `index.html?workshop=${id}`;
  if (!isTauri) { window.open(`/${url}`, `workshop-${id}`, "popup,width=860,height=720"); return; }
  const [{ WebviewWindow }, { LogicalPosition }] = await Promise.all([import("@tauri-apps/api/webviewWindow"), import("@tauri-apps/api/dpi")]);
  const label = `workshop-${id}`;
  const open = await WebviewWindow.getByLabel(label);
  if (open) return open.setFocus();
  const created = new WebviewWindow(label, {
    url, title: "Workshop", width: 860, height: 720, minWidth: 560, minHeight: 420,
    titleBarStyle: "overlay", hiddenTitle: true, dragDropEnabled: false,
    trafficLightPosition: new LogicalPosition(18, 28), // the same as main, in tauri.conf.json
  });
  await new Promise<void>((ok, no) => {
    void created.once("tauri://created", () => ok());
    void created.once("tauri://error", (e) => no(new Error(String(e.payload))));
  });
}

export async function closeWindow(): Promise<void> {
  if (isTauri) await (await win()).destroy();
  else window.close();
}

export async function focusWindow(): Promise<void> {
  if (!isTauri) return window.focus();
  const w = await win();
  await w.show();
  await w.setFocus();
}

export async function toggleFullscreen(): Promise<void> {
  if (!isTauri) return document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  const w = await win();
  await w.setFullscreen(!(await w.isFullscreen()));
}

const INTERACTIVE = 'button, a, input, textarea, [role="button"], [contenteditable="true"], [data-no-drag]';

/** The overlay title bar gives no drag area, so header rows opt in with onMouseDown={dragWindow}. */
export function dragWindow(e: MouseEvent<HTMLElement>): void {
  if (!isTauri || e.button !== 0 || (e.target as HTMLElement).closest(INTERACTIVE)) return;
  e.preventDefault();
  void win().then((w) => (e.detail >= 2 ? w.toggleMaximize() : w.startDragging()));
}

export async function openExternal(url: string): Promise<void> {
  if (!/^(https?:|mailto:)/i.test(url)) return;
  if (isTauri) await (await import("@tauri-apps/api/core")).invoke("open_url", { url });
  else window.open(url, "_blank", "noopener");
}
