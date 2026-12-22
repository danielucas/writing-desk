import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, ChevronDown, ImagePlus, Italic, Link2, List, ListOrdered, Minus, Strikethrough, Superscript, Underline,
} from "lucide-react";
import { useRef } from "react";
import { IconButton, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui";
import { focusText } from "./focus";
import { insertImages, surfaceDo } from "./Surface";

const ALIGN = { left: AlignLeft, center: AlignCenter, right: AlignRight };
const Line = () => <span className="mx-1.5 h-5 w-px shrink-0 bg-line" />;

export function Toolbar({ editor }: { editor: Editor | null }) {
  return editor ? <Bar editor={editor} /> : <div className="h-10" />;
}

function Bar({ editor }: { editor: Editor }) {
  const picker = useRef<HTMLInputElement>(null);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: ([1, 2, 3] as const).find((level) => e.isActive("heading", { level })) ?? (e.isActive("blockquote") ? "quote" as const : 0 as const),
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"), link: e.isActive("link"),
      bullet: e.isActive("bulletList"), number: e.isActive("orderedList"),
      align: (["center", "right"] as const).find((textAlign) => e.isActive({ textAlign })) ?? ("left" as const),
    }),
  });
  const run = () => editor.chain().focus();
  const heading = (level: 1 | 2 | 3) => run().setHeading({ level }).run();
  const Align = ALIGN[s.align];
  const label = s.style === "quote" ? "Quote" : s.style ? `Heading ${s.style}` : "Body";
  // Menus take focus while open; give it back to the text, not to the menu button.
  const back = (e: Event) => { e.preventDefault(); focusText(editor); };

  return (
    <div role="toolbar" aria-label="Formatting" className="flex min-h-10 shrink-0 flex-wrap items-center justify-center gap-0.5 px-3" onMouseDown={(e) => e.preventDefault()}>
      <Menu>
        <MenuTrigger className="flex h-8 w-28 items-center justify-between rounded-lg px-2.5 text-[13px] font-medium text-ink-2 hover:bg-hover hover:text-ink">
          {label}<ChevronDown className="size-3.5 opacity-60" />
        </MenuTrigger>
        <MenuContent onCloseAutoFocus={back}>
          <MenuItem onSelect={() => run().clearNodes().run()}>Body</MenuItem>
          <MenuItem className="font-serif text-xl" onSelect={() => heading(1)}>Heading 1</MenuItem>
          <MenuItem className="font-serif text-lg" onSelect={() => heading(2)}>Heading 2</MenuItem>
          <MenuItem className="font-serif text-base" onSelect={() => heading(3)}>Heading 3</MenuItem>
          <MenuItem className="border-l-2 border-amber-strong" onSelect={() => run().toggleBlockquote().run()}>Quote</MenuItem>
        </MenuContent>
      </Menu>
      <Line />
      <IconButton label="Bold" keys="⌘B" on={s.bold} onClick={() => run().toggleBold().run()}><Bold /></IconButton>
      <IconButton label="Italic" keys="⌘I" on={s.italic} onClick={() => run().toggleItalic().run()}><Italic /></IconButton>
      <IconButton label="Underline" keys="⌘U" on={s.underline} onClick={() => run().toggleUnderline().run()}><Underline /></IconButton>
      <IconButton label="Strikethrough" on={s.strike} onClick={() => run().toggleStrike().run()}><Strikethrough /></IconButton>
      <IconButton label="Link" on={s.link} onClick={() => surfaceDo("link")}><Link2 /></IconButton>
      <Line />
      <IconButton label="Bulleted list" on={s.bullet} onClick={() => run().toggleBulletList().run()}><List /></IconButton>
      <IconButton label="Numbered list" on={s.number} onClick={() => run().toggleOrderedList().run()}><ListOrdered /></IconButton>
      <Menu>
        <MenuTrigger asChild><button type="button" aria-label="Alignment" className="flex h-8 items-center gap-0.5 rounded-lg px-1.5 text-ink-2 hover:bg-hover hover:text-ink"><Align className="size-[17px] stroke-[1.75]" /><ChevronDown className="size-3 opacity-60" /></button></MenuTrigger>
        <MenuContent className="min-w-36" onCloseAutoFocus={back}>
          <MenuItem onSelect={() => run().unsetTextAlign().run()}><AlignLeft /> Left</MenuItem>
          <MenuItem onSelect={() => run().setTextAlign("center").run()}><AlignCenter /> Center</MenuItem>
          <MenuItem onSelect={() => run().setTextAlign("right").run()}><AlignRight /> Right</MenuItem>
        </MenuContent>
      </Menu>
      <Line />
      <IconButton label="Footnote" keys="⌘⇧N" onClick={() => surfaceDo("footnote")}><Superscript /></IconButton>
      <IconButton label="Image" onClick={() => picker.current?.click()}><ImagePlus /></IconButton>
      <IconButton label="Section break" onClick={() => run().setHorizontalRule().run()}><Minus /></IconButton>
      <input
        ref={picker} type="file" accept="image/*" multiple hidden
        onChange={(e) => { void insertImages(editor, [...(e.target.files ?? [])]); e.target.value = ""; }}
      />
    </div>
  );
}
