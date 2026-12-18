import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";

export interface UpdateCheck {
  folder: string;
  behind: number;
  installed: string;
  folderVersion: string | null;
  /** La carpeta ya tiene una versión más nueva que la instalada; falta compilarla. */
  pendingBuild: boolean;
  summary: string;
  dirty: boolean;
  dev: boolean;
}

export interface UpdateProgress {
  running: boolean;
  step: string;
  line: string;
  done: boolean;
  error: string | null;
}

/** Error del backend cuando no sabe dónde está la carpeta del proyecto. */
export const NO_FOLDER = "sin-carpeta";

export const checkForUpdate = () => invoke<UpdateCheck>("update_check");
export const startUpdate = () => invoke<void>("update_start");
export const updateStatus = () => invoke<UpdateProgress>("update_status");
export const setUpdateFolder = (path: string) => invoke<string>("update_set_folder", { path });

export function onUpdateProgress(handler: (p: UpdateProgress) => void): Promise<() => void> {
  return listen<UpdateProgress>("update-progress", (e) => handler(e.payload));
}

/** Abre el selector de carpetas de Windows. Devuelve null si se cancela. */
export async function pickFolder(): Promise<string | null> {
  const chosen = await open({ directory: true, multiple: false });
  return typeof chosen === "string" ? chosen : null;
}
