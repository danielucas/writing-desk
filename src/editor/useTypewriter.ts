import type { Editor } from "@tiptap/core";
import { useEffect, type RefObject } from "react";

/** Keeps the line being written at the middle of the window. Clicking or scrolling around is left alone until the next keystroke. */
export function useTypewriter(editor: Editor | null, scroller: RefObject<HTMLElement | null>, on: boolean, size: number): void {
  useEffect(() => {
    const el = scroller.current;
    if (!editor || !el || !on) return;
    let frame = 0;
    let target = 0;
    let at = 0;
    let keyed = false;
    const still = matchMedia("(prefers-reduced-motion: reduce)");

    const step = () => {
      at += (target - at) * 0.22;
      if (Math.abs(target - at) < 0.5) { el.scrollTop = target; frame = 0; return; }
      el.scrollTop = at;
      frame = requestAnimationFrame(step);
    };
    const center = (glide = true) => {
      if (editor.isDestroyed) return;
      const line = editor.view.coordsAtPos(editor.state.selection.head);
      const box = el.getBoundingClientRect();
      target = Math.max(0, el.scrollTop + (line.top + line.bottom) / 2 - (box.top + box.height / 2));
      // Animation frames stop in hidden windows, so never depend on them.
      if (!glide || still.matches || document.hidden) { cancelAnimationFrame(frame); frame = 0; el.scrollTop = target; return; }
      if (!frame) { at = el.scrollTop; frame = requestAnimationFrame(step); }
    };
    const stop = () => { cancelAnimationFrame(frame); frame = 0; };
    const onKey = () => { keyed = true; };
    const onPointer = () => { keyed = false; stop(); };
    const onTransaction = ({ transaction }: { transaction: { docChanged: boolean; selectionSet: boolean } }) => {
      if (transaction.docChanged || (transaction.selectionSet && keyed)) center();
    };

    const settle = setTimeout(() => center(false), 0);
    const resize = new ResizeObserver(() => center(false));
    resize.observe(el);
    editor.on("transaction", onTransaction);
    el.addEventListener("keydown", onKey, true);
    el.addEventListener("pointerdown", onPointer, true);
    el.addEventListener("wheel", stop, { passive: true });
    return () => {
      clearTimeout(settle);
      stop();
      resize.disconnect();
      editor.off("transaction", onTransaction);
      el.removeEventListener("keydown", onKey, true);
      el.removeEventListener("pointerdown", onPointer, true);
      el.removeEventListener("wheel", stop);
    };
  }, [editor, scroller, on, size]);
}
