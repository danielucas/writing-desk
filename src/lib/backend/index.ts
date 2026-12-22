import { isTauri } from "@/lib/env";
import { browserBackend } from "./browser";
import { prepare, tauriBackend } from "./tauri";
import type { Backend } from "./types";

export const api: Backend = isTauri ? tauriBackend : browserBackend;
export const ready: Promise<void> = isTauri ? prepare() : Promise.resolve();
export type * from "./types";
