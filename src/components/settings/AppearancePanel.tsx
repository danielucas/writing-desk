import type { CSSProperties } from "react";
import { resize } from "@/desk";
import { setPref, useDesk } from "@/store";
import { Choice, Group, Stepper } from "./parts";

export function AppearancePanel() {
  const { theme, typeface, width } = useDesk((s) => s.prefs);
  const size = useDesk((s) => s.size.page);
  return (
    <>
      <Group>
        <Choice
          label="Theme" value={theme} onChange={(v) => setPref("theme", v)}
          options={[{ value: "system", label: "Match Mac" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]}
        />
      </Group>
      <Group title="The page">
        <Choice
          label="Typeface" value={typeface} onChange={(v) => setPref("typeface", v)}
          options={[{ value: "sans", label: "Figtree" }, { value: "serif", label: "Newsreader", className: "font-serif text-[14.5px]" }]}
        />
        <Stepper label="Text size" hint="Also ⌘+ and ⌘− while writing" value={size} onStep={(by) => resize("page", by)} />
        <Choice
          label="Line width" value={width} onChange={(v) => setPref("width", v)}
          options={[{ value: "narrow", label: "Narrow" }, { value: "medium", label: "Medium" }, { value: "wide", label: "Wide" }]}
        />
      </Group>
      <div aria-hidden className="page max-h-44 overflow-hidden rounded-xl border border-line bg-paper px-5 py-4" style={{ "--size": `${size}px` } as CSSProperties}>
        <div className="prose"><p>She wrote every letter twice. The first was for finding out what she meant, and the second was for sending.</p></div>
      </div>
    </>
  );
}
