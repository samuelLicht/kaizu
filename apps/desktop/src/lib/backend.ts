import { invoke } from "@tauri-apps/api/core";

export type Tier = "alto" | "medio" | "liviano";

export interface AppInfo {
  version: string;
  schemaVersion: number;
  documentCount: number;
  ramBytes: number;
  profile: { tier: Tier; render: "universo3d" | "universo2d" };
}

/** True cuando la interfaz corre dentro de la app de escritorio. */
export function isDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Datos del equipo y de la base. En la versión web devuelve null. */
export async function loadAppInfo(): Promise<AppInfo | null> {
  if (!isDesktop()) return null;
  return invoke<AppInfo>("app_info");
}
