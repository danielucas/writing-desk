import type { Editor } from "@tiptap/core";
import { Selection, TextSelection } from "@tiptap/pm/state";

/**
 * Focus the text now. TipTap's own focus command waits for an animation frame, which
 * drops the first letters of someone typing fast and never comes in a hidden window.
 */
export function focusText(editor: Editor | null, at?: number | "start"): void {
  if (!editor || editor.isDestroyed) return;
  const { state, view } = editor;
  if (at !== undefined) {
    const selection = at === "start" ? Selection.atStart(state.doc) : TextSelection.near(state.doc.resolve(at));
    view.dispatch(state.tr.setSelection(selection));
  }
  view.focus();
}
