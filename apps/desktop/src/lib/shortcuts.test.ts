import { shortcutFor } from "./shortcuts";

const key = (k: string, extra: Partial<KeyboardEvent> = {}) => ({
  key: k,
  code: "",
  ctrlKey: true,
  metaKey: false,
  altKey: false,
  ...extra,
});

describe("shortcutFor", () => {
  it("Ctrl+K abre la paleta", () => {
    expect(shortcutFor(key("k"))).toBe("palette");
    expect(shortcutFor(key("K"))).toBe("palette");
  });

  it("Ctrl+\\ cambia entre universo y lectura, también por el código físico de la tecla", () => {
    expect(shortcutFor(key("\\"))).toBe("switchView");
    expect(shortcutFor(key("º", { code: "Backslash" }))).toBe("switchView");
  });

  it("Ctrl+F busca en el documento", () => {
    expect(shortcutFor(key("f"))).toBe("find");
  });

  it("sin Ctrl no hay atajo", () => {
    expect(shortcutFor(key("k", { ctrlKey: false }))).toBeNull();
  });

  it("AltGr (Ctrl+Alt) no dispara atajos", () => {
    expect(shortcutFor(key("\\", { altKey: true }))).toBeNull();
  });
});
