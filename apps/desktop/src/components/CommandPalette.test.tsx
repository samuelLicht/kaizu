import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommandPalette, filterCommands, type Command } from "./CommandPalette";

const make = (overrides: Partial<Command>[]): Command[] =>
  overrides.map((o, i) => ({ id: `c${i}`, label: `Comando ${i}`, run: vi.fn(), ...o }));

describe("filterCommands", () => {
  it("encuentra sin importar tildes ni mayúsculas", () => {
    const cmds = make([{ label: "Búsqueda" }, { label: "Universo" }]);
    expect(filterCommands(cmds, "BUSQUEDA").map((c) => c.label)).toEqual(["Búsqueda"]);
  });
});

describe("CommandPalette", () => {
  it("ejecuta el comando elegido con Enter y se cierra", async () => {
    const cmds = make([{ label: "Mostrar u ocultar el universo" }, { label: "Restablecer" }]);
    const onClose = vi.fn();
    render(<CommandPalette commands={cmds} onClose={onClose} />);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(cmds[1]?.run).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("no ejecuta un comando deshabilitado", async () => {
    const cmds = make([{ label: "Importar documento", disabled: true }]);
    const onClose = vi.fn();
    render(<CommandPalette commands={cmds} onClose={onClose} />);
    await userEvent.keyboard("{Enter}");
    expect(cmds[0]?.run).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Escape la cierra", async () => {
    const onClose = vi.fn();
    render(<CommandPalette commands={make([{}])} onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("avisa cuando no hay resultados", async () => {
    render(<CommandPalette commands={make([{ label: "Universo" }])} onClose={() => {}} />);
    await userEvent.type(screen.getByRole("combobox"), "zzz");
    expect(screen.getByText("No hay comandos con ese nombre.")).toBeTruthy();
  });
});
