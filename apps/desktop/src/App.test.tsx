import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";

// WebGL no existe en las pruebas: se reemplaza la prueba del universo por un marcador.
vi.mock("./poc/UniverseBench", () => ({
  default: () => <div role="dialog" aria-label="Prueba del universo" />,
}));

describe("App", () => {
  it("arranca en el universo, vacío y con la opción de ver un ejemplo", () => {
    render(<App />);
    expect(screen.getByRole("region", { name: "Universo de conceptos" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Aquí vivirán tus materias" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Universo" }).getAttribute("aria-current")).toBe("page");
  });

  it("un planeta de ejemplo abre su panel de guías y Escape lo cierra", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Ver un ejemplo" }));
    await user.click(screen.getByRole("button", { name: "Abrir Bases de datos, 18 conceptos" }));
    const panel = screen.getByRole("complementary", { name: "Bases de datos" });
    expect(panel.textContent).toContain("Guía de estudio");
    expect(panel.textContent).toContain("Normalización");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("los planetas se abren también con el teclado", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Ver un ejemplo" }));
    screen.getByRole("button", { name: /Abrir Redes de computadores/ }).focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("complementary", { name: "Redes de computadores" })).toBeTruthy();
  });

  it("Ctrl+\\ cambia entre el universo y la lectura", () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "\\", code: "Backslash", ctrlKey: true });
    expect(screen.getByRole("heading", { name: "Importa tu primer PDF o documento de Word" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Universo de conceptos" })).toBeNull();
    fireEvent.keyDown(window, { key: "\\", code: "Backslash", ctrlKey: true });
    expect(screen.getByRole("region", { name: "Universo de conceptos" })).toBeTruthy();
  });

  it("Ctrl+K abre la paleta de comandos", () => {
    render(<App />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: "Paleta de comandos" })).toBeTruthy();
  });

  it("el botón Actualizar abre la ventana de actualización", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Actualizar" }));
    const dialog = screen.getByRole("dialog", { name: "Actualizar Kaizu" });
    expect(dialog.textContent).toContain("solo funciona en la app de escritorio");
  });

  it("la paleta abre la prueba del universo con 2.000 estrellas", async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await user.keyboard("prueba");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("dialog", { name: "Prueba del universo" })).toBeTruthy();
  });
});
