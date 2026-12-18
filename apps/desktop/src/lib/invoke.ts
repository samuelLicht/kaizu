import { invoke as tauriInvoke } from "@tauri-apps/api/core";

/** True cuando la interfaz corre dentro de la app de escritorio. */
export function isDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** True en la demo web: la interfaz con datos de ejemplo, sin IA. */
export function isDemo(): boolean {
  return !isDesktop() && import.meta.env.VITE_DEMO === "1";
}

/** Hay datos que leer: la app de escritorio o la demo web. */
export function hasData(): boolean {
  return isDesktop() || isDemo();
}

/** Llama al núcleo en Rust, o a la demo en memoria en la versión web. */
export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (isDemo()) {
    const demo = await import("../demo/backend");
    return demo.handle(cmd, args ?? {}) as Promise<T>;
  }
  return tauriInvoke<T>(cmd, args);
}
