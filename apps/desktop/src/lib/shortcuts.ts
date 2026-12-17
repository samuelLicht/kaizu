export type ShortcutAction = "palette" | "switchView" | "find";

/** Traduce una tecla a una acción de Kaizu, o null si no es un atajo. */
export function shortcutFor(e: Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey">): ShortcutAction | null {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey) return null;
  if (e.key.toLowerCase() === "k") return "palette";
  if (e.key.toLowerCase() === "f") return "find";
  // En teclados en español la tecla de la barra invertida cambia; se mira también el código físico.
  if (e.key === "\\" || e.code === "Backslash" || e.code === "IntlBackslash") return "switchView";
  return null;
}
