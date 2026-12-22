import { EditorContent, useEditor } from "@tiptap/react";
import { extensions } from "@/editor/extensions";
import { footnotes } from "@/editor/anchors";
import { RichInline } from "./RichInline";

/** A stored document exactly as it was, not editable. Give it a key: it doesn't follow content changes. */
export function ReadOnly({ content }: { content: string }) {
  const editor = useEditor({ extensions: extensions(), content: JSON.parse(content), editable: false, editorProps: { attributes: { class: "prose selectable" } } });
  const notes = footnotes(editor.state.doc);
  return (
    <>
      <EditorContent editor={editor} />
      {notes.length > 0 && (
        <ol className="mt-[3.5em] border-t border-line pt-[1.2em] text-[0.8em] leading-relaxed text-ink-2">
          {notes.map((n, i) => <li key={n.id} className="flex gap-2.5 py-1"><span className="min-w-[1.2em] font-semibold text-accent">{i + 1}</span><span><RichInline nodes={n.note} /></span></li>)}
        </ol>
      )}
    </>
  );
}
