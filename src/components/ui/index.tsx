import { Dialog as RDialog, DropdownMenu as RMenu, Tooltip as RTooltip } from "radix-ui";
import { Check, ChevronRight } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

const VARIANTS = {
  primary: "bg-accent text-accent-ink hover:brightness-110",
  quiet: "text-ink-2 hover:bg-hover hover:text-ink",
  outline: "border border-line bg-raised text-ink hover:bg-hover",
  danger: "bg-danger text-paper hover:brightness-110",
};

export function Button({ variant = "quiet", className, ...props }: ComponentProps<"button"> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-medium whitespace-nowrap transition-colors",
        "disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
        VARIANTS[variant], className,
      )}
      {...props}
    />
  );
}

export function Tip({ label, keys, children, side = "bottom" }: { label: string; keys?: string; children: ReactNode; side?: "top" | "bottom" | "right" }) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content side={side} sideOffset={6} className="fade z-50 flex items-center gap-2 rounded-md bg-ink px-2 py-1 text-xs font-medium text-paper">
          {label}
          {keys && <span className="opacity-60">{keys}</span>}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}
export const TipProvider = ({ children }: { children: ReactNode }) => <RTooltip.Provider delayDuration={450}>{children}</RTooltip.Provider>;

type IconButtonProps = ComponentProps<"button"> & { label: string; keys?: string; on?: boolean; tipSide?: "top" | "bottom" | "right" };
export function IconButton({ label, keys, on, tipSide, className, ...props }: IconButtonProps) {
  return (
    <Tip label={label} keys={keys} side={tipSide}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={on}
        className={cn(
          "inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg px-1.5 text-ink-2 transition-colors hover:bg-hover hover:text-ink",
          "disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-[17px] [&_svg]:stroke-[1.75]",
          on && "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent", className,
        )}
        {...props}
      />
    </Tip>
  );
}

/* ── menus ── */

export const Menu = RMenu.Root;
export const MenuTrigger = RMenu.Trigger;
export const MenuSub = RMenu.Sub;

const panel = "rise z-50 max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] min-w-44 overflow-y-auto rounded-xl border border-line bg-raised p-1 shadow-float";
const row = "flex cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] text-ink outline-none data-[highlighted]:bg-hover data-[disabled]:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-3";

export const MenuContent = ({ className, ...p }: ComponentProps<typeof RMenu.Content>) => (
  <RMenu.Portal><RMenu.Content sideOffset={5} align="start" collisionPadding={8} className={cn(panel, className)} {...p} /></RMenu.Portal>
);
export const MenuItem = ({ className, danger, ...p }: ComponentProps<typeof RMenu.Item> & { danger?: boolean }) => (
  <RMenu.Item className={cn(row, danger && "text-danger [&_svg]:text-danger", className)} {...p} />
);
export const MenuCheck = ({ checked, children, ...p }: ComponentProps<typeof RMenu.CheckboxItem>) => (
  <RMenu.CheckboxItem checked={checked} className={row} {...p}>
    <span className="flex-1">{children}</span>
    <Check className={checked ? "text-accent!" : "invisible"} />
  </RMenu.CheckboxItem>
);
export const MenuSubTrigger = ({ className, children, ...p }: ComponentProps<typeof RMenu.SubTrigger>) => (
  <RMenu.SubTrigger className={cn(row, className)} {...p}>{children}<ChevronRight className="ml-auto size-3.5!" /></RMenu.SubTrigger>
);
export const MenuSubContent = (p: ComponentProps<typeof RMenu.SubContent>) => (
  <RMenu.Portal><RMenu.SubContent sideOffset={4} collisionPadding={8} className={panel} {...p} /></RMenu.Portal>
);
export const MenuLine = () => <RMenu.Separator className="mx-2 my-1 h-px bg-line" />;

/* ── dialogs ── */

export function Dialog({ open, onClose, title, description, children, className }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; className?: string;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <RDialog.Portal>
        <RDialog.Overlay className="fade fixed inset-0 z-40 bg-[rgb(40_30_18/0.28)]" />
        <RDialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn("rise fixed inset-x-0 top-[18vh] z-40 mx-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-line bg-raised p-5 shadow-float outline-none", className)}
        >
          <RDialog.Title className="font-serif text-xl font-medium tracking-tight">{title}</RDialog.Title>
          {description && <RDialog.Description className="mt-1.5 text-ink-2">{description}</RDialog.Description>}
          {children}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export const field = "w-full rounded-lg border border-line bg-paper px-3 py-2 text-[14px] text-ink outline-none transition-colors focus:border-accent";
