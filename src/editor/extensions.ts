import type { Extensions } from "@tiptap/core";
import { TextAlign } from "@tiptap/extension-text-align";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { CleanPaste, CommentMark, DraftHighlight, Footnote, WorkshopBlocks, WorkshopMark } from "./anchors";
import { Figure } from "./figure";

/** The document schema. Everything that opens stored writing must use exactly this set. */
export function extensions(placeholder = ""): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      // Code marks exclude every other mark, which would silently drop comments.
      code: false,
      codeBlock: false,
      link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      dropcursor: { color: "var(--accent)", width: 2 },
    }),
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    Placeholder.configure({ placeholder, includeChildren: false }),
    Figure,
    Footnote,
    CommentMark,
    WorkshopMark,
    WorkshopBlocks,
    DraftHighlight,
    CleanPaste,
  ];
}

export const EMPTY_DOC = JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });
