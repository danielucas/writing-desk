import type { ReactNode } from "react";

export function PanelEmpty({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 pt-14 text-center [&>svg]:size-7 [&>svg]:stroke-[1.25] [&>svg]:text-accent">
      {icon}
      <p className="mt-3 font-serif text-lg">{title}</p>
      <p className="mt-1 text-[13px] text-ink-2">{children}</p>
    </div>
  );
}
