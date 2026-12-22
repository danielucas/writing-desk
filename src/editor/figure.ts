import { mergeAttributes, Node } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { api } from "@/lib/backend";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    figure: { insertFigure: (image: string, pos?: number) => ReturnType };
  }
}

/** An image with an editable caption. `image` is a stored file name, never a URL. */
export const Figure = Node.create({
  name: "figure",
  group: "block",
  content: "inline*",
  draggable: true,
  isolating: true,

  addAttributes() {
    return {
      image: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-image") ?? "",
        renderHTML: (a) => ({ "data-image": a.image }),
      },
      commentId: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-comment-id"),
        renderHTML: (a) => (a.commentId ? { "data-comment-id": a.commentId } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "figure[data-image]", contentElement: "figcaption" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes), ["img", { src: api.imageUrl(node.attrs.image) }], ["figcaption", 0]];
  },

  addNodeView() {
    return ({ node, view, getPos }) => {
      let current = node;
      const dom = document.createElement("figure");
      const img = document.createElement("img");
      const caption = document.createElement("figcaption");
      caption.dataset.placeholder = "Add a caption";
      img.draggable = false;
      img.contentEditable = "false";
      dom.append(img, caption);
      // Left alone, a click on the image lands in its caption, and the image could never be commented on.
      img.addEventListener("click", () => {
        const pos = getPos();
        if (!view.editable || pos === undefined) return;
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
        view.focus();
      });
      const sync = () => {
        const url = api.imageUrl(current.attrs.image);
        if (img.getAttribute("src") !== url) img.src = url;
        img.alt = current.textContent;
        for (const [name, value] of [["commentId", current.attrs.commentId], ["workshopId", current.attrs.workshopId]]) {
          if (value) dom.dataset[name] = value;
          else delete dom.dataset[name];
        }
        caption.classList.toggle("is-empty", current.content.size === 0);
      };
      sync();
      return {
        dom,
        contentDOM: caption,
        update(next) {
          if (next.type !== current.type) return false;
          current = next;
          sync();
          return true;
        },
        selectNode: () => dom.classList.add("is-selected"),
        deselectNode: () => dom.classList.remove("is-selected"),
        ignoreMutation: (m) => m.type !== "selection" && !caption.contains(m.target),
      };
    };
  },

  addCommands() {
    return {
      // Leaves the caret in the caption; Return from there carries on below the image.
      insertFigure: (image, pos) => ({ tr, dispatch }) => {
        const { $to } = tr.selection;
        let from = pos ?? ($to.depth > 0 ? $to.after(1) : $to.pos);
        const to = from;
        const top = $to.depth > 0 ? $to.node(1) : null;
        if (pos === undefined && top?.type.name === "paragraph" && !top.content.size) from = $to.before(1);
        if (!dispatch) return true;
        tr.replaceWith(from, to, this.type.create({ image }));
        tr.setSelection(TextSelection.create(tr.doc, from + 1));
        return true;
      },
    };
  },

  addKeyboardShortcuts() {
    const inCaption = () => this.editor.state.selection.$from.parent.type === this.type;
    return {
      Enter: () => {
        if (!inCaption()) return false;
        const { state, view } = this.editor;
        const after = state.selection.$from.after();
        const next = state.doc.resolve(after).nodeAfter;
        const tr = state.tr;
        if (next?.type.name !== "paragraph" || next.content.size > 0) tr.insert(after, state.schema.nodes.paragraph.create());
        view.dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
        return true;
      },
      Backspace: () => {
        const { selection } = this.editor.state;
        if (!inCaption() || !selection.empty || selection.$from.parentOffset > 0) return false;
        return this.editor.commands.setNodeSelection(selection.$from.before());
      },
    };
  },
});
