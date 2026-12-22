/** The pieces every settings panel is built from. */
import { RadioGroup, Switch } from "radix-ui";
import { Minus, Plus } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { IconButton } from "../ui";

export const Group = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section className="mb-5 last:mb-0">
    {title && <h3 className="mb-1.5 text-xs font-medium text-ink-3">{title}</h3>}
    <div className="divide-y divide-line rounded-xl border border-line bg-paper px-3.5">{children}</div>
  </section>
);

export const Item = ({ label, hint, htmlFor, children }: { label: string; hint?: ReactNode; htmlFor?: string; children: ReactNode }) => (
  <div className="flex min-h-12 items-center justify-between gap-4 py-2.5 text-[13.5px]">
    <div className="min-w-0">
      <label htmlFor={htmlFor}>{label}</label>
      {hint && <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">{hint}</p>}
    </div>
    <div className="flex shrink-0 items-center gap-1">{children}</div>
  </div>
);

export function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <Item label={label} hint={hint} htmlFor={id}>
      <Switch.Root id={id} checked={on} onCheckedChange={onChange} className="h-[22px] w-9 rounded-full bg-ink-3/45 p-0.5 transition-colors data-[state=checked]:bg-accent">
        <Switch.Thumb className="block size-[18px] rounded-full bg-[light-dark(#fff,var(--paper))] shadow-sm transition-transform data-[state=checked]:translate-x-3.5" />
      </Switch.Root>
    </Item>
  );
}

export function Choice<T extends string>({ label, hint, value, options, onChange }: {
  label: string; hint?: string; value: T; options: { value: T; label: string; className?: string }[]; onChange: (value: T) => void;
}) {
  return (
    <Item label={label} hint={hint}>
      <RadioGroup.Root aria-label={label} orientation="horizontal" value={value} onValueChange={(v) => onChange(v as T)} className="flex rounded-lg bg-hover p-0.5">
        {options.map((o) => (
          <RadioGroup.Item
            key={o.value} value={o.value}
            className={cn("h-7 rounded-md px-3 text-[13px] font-medium text-ink-2 data-[state=checked]:bg-picked data-[state=checked]:text-ink data-[state=checked]:shadow-sm", o.className)}
          >
            {o.label}
          </RadioGroup.Item>
        ))}
      </RadioGroup.Root>
    </Item>
  );
}

export const Stepper = ({ label, hint, value, onStep }: { label: string; hint?: string; value: number; onStep: (by: number | null) => void }) => (
  <Item label={label} hint={hint}>
    <IconButton label={`${label}: smaller`} onClick={() => onStep(-1)}><Minus /></IconButton>
    <button type="button" aria-label={`${label}: ${value}. Back to the default`} className="h-8 w-10 rounded-lg text-[13px] text-ink-2 tabular-nums hover:bg-hover" onClick={() => onStep(null)}>{value}</button>
    <IconButton label={`${label}: larger`} onClick={() => onStep(1)}><Plus /></IconButton>
  </Item>
);

export const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="selectable mb-4 rounded-lg bg-hover px-3 py-2 text-[13px] break-words text-danger">{children}</p>
);
