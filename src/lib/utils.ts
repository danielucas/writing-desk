import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const dayYear = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

export const clock = (t: number) => time.format(t);

export function dayLabel(t: number): string {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  if (t >= midnight.getTime()) return "Today";
  const yesterday = new Date(midnight);
  yesterday.setDate(yesterday.getDate() - 1);
  if (t >= yesterday.getTime()) return "Yesterday";
  return (new Date(t).getFullYear() === midnight.getFullYear() ? day : dayYear).format(t);
}

export const when = (t: number) => (dayLabel(t) === "Today" ? clock(t) : dayLabel(t));
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
