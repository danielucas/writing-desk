import { resize } from "@/desk";
import { setPref, useDesk } from "@/store";
import { Group, Stepper, Toggle } from "./parts";

export function WritingPanel() {
  const { spelling, wordCount, centerLine } = useDesk((s) => s.prefs);
  const size = useDesk((s) => s.size.focus);
  return (
    <>
      <Group>
        <Toggle label="Check spelling" hint="Underlines words as you type" on={spelling} onChange={(v) => setPref("spelling", v)} />
        <Toggle label="Show the word count" hint="Above the page, and in focus mode's controls" on={wordCount} onChange={(v) => setPref("wordCount", v)} />
      </Group>
      <Group title="Focus mode">
        <Toggle label="Keep the line you're writing in the middle" on={centerLine} onChange={(v) => setPref("centerLine", v)} />
        <Stepper label="Text size" hint="Separate from the normal page" value={size} onStep={(by) => resize("focus", by)} />
      </Group>
    </>
  );
}
