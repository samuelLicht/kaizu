import { fireEvent, render, screen } from "@testing-library/react";
import { App } from "./App";

describe("App", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
    window.localStorage.clear();
  });

  it("muestra la pantalla vacía con el universo y la lectura", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Importa tu primer PDF o documento de Word" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Universo de conceptos" })).toBeTruthy();
    expect(screen.getByRole("separator")).toBeTruthy();
  });

  it("Ctrl+\\ oculta y vuelve a mostrar el universo", () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "\\", code: "Backslash", ctrlKey: true });
    expect(screen.queryByRole("region", { name: "Universo de conceptos" })).toBeNull();
    fireEvent.keyDown(window, { key: "\\", code: "Backslash", ctrlKey: true });
    expect(screen.getByRole("region", { name: "Universo de conceptos" })).toBeTruthy();
  });

  it("Ctrl+K abre la paleta de comandos", () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: "Paleta de comandos" })).toBeTruthy();
  });

  it("arranca sin universo en pantallas angostas", () => {
    Object.defineProperty(window, "innerWidth", { value: 1100, configurable: true });
    render(<App />);
    expect(screen.queryByRole("region", { name: "Universo de conceptos" })).toBeNull();
  });

  it("el separador se mueve con las flechas", () => {
    render(<App />);
    const sep = screen.getByRole("separator");
    const before = Number(sep.getAttribute("aria-valuenow"));
    fireEvent.keyDown(sep, { key: "ArrowRight" });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBeGreaterThan(before);
  });
});
