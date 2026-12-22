import { Tabs } from "radix-ui";
import { ArrowDownToLine, CloudUpload, Palette, PenLine, X } from "lucide-react";
import type { ComponentType } from "react";
import { set, useDesk, type SettingsPanel } from "@/store";
import { Dialog, IconButton } from "../ui";
import { AppearancePanel } from "./AppearancePanel";
import { BackupPanel } from "./BackupPanel";
import { UpdatesPanel } from "./UpdatesPanel";
import { WritingPanel } from "./WritingPanel";

const PANELS: { id: SettingsPanel; label: string; icon: ComponentType; Panel: ComponentType }[] = [
  { id: "appearance", label: "Appearance", icon: Palette, Panel: AppearancePanel },
  { id: "writing", label: "Writing", icon: PenLine, Panel: WritingPanel },
  { id: "backup", label: "Backup", icon: CloudUpload, Panel: BackupPanel },
  { id: "updates", label: "Updates", icon: ArrowDownToLine, Panel: UpdatesPanel },
];

export function SettingsDialog() {
  const panel = useDesk((s) => s.settings);
  const attention: Partial<Record<SettingsPanel, string | false>> = {
    backup: useDesk((s) => !!s.backup?.error) && "bg-danger",
    updates: useDesk((s) => !!s.update) && "bg-accent",
  };
  const close = () => set({ settings: null });
  return (
    <Dialog open={!!panel} onClose={close} title="Settings" className="top-[9vh] flex h-[min(36rem,82vh)] max-w-3xl flex-col">
      <Tabs.Root orientation="vertical" value={panel ?? ""} onValueChange={(v) => set({ settings: v as SettingsPanel })} className="mt-4 flex min-h-0 flex-1 gap-5">
        <Tabs.List aria-label="Settings" className="-ml-1.5 w-40 shrink-0 space-y-px">
          {PANELS.map(({ id, label, icon: Icon }) => (
            <Tabs.Trigger
              key={id} value={id}
              className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13.5px] transition-colors hover:bg-hover data-[state=active]:bg-press [&_svg]:size-4 [&_svg]:stroke-[1.75] [&_svg]:text-ink-3"
            >
              <Icon /> {label}
              {attention[id] && <span role="img" aria-label="Needs attention" className={`ml-auto size-1.5 rounded-full ${attention[id]}`} />}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {PANELS.map(({ id, Panel }) => (
          <Tabs.Content key={id} value={id} tabIndex={-1} className="-mr-5 -mb-5 min-w-0 flex-1 overflow-y-auto pr-5 pb-5 outline-none"><Panel /></Tabs.Content>
        ))}
      </Tabs.Root>
      {/* Last, so opening puts focus on the panel list. */}
      <IconButton label="Close" className="absolute top-4 right-4" onClick={close}><X /></IconButton>
    </Dialog>
  );
}
