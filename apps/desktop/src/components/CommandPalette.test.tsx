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

  it("busca en los documentos y abre el resultado elegido", async () => {
    const hit = {
      documentId: 3,
      documentTitle: "1984",
      page: 166,
      block: 40,
      section: null,
      snippet: "la \uE000Policía\uE001 del Pensamiento",
    };
    const onSearch = vi.fn().mockResolvedValue([hit]);
    const onOpenHit = vi.fn();
    render(<CommandPalette commands={[]} onClose={vi.fn()} onSearch={onSearch} onOpenHit={onOpenHit} />);
    await userEvent.keyboard("policia");
    const option = await screen.findByRole("option", { name: /1984/ });
    expect(option.querySelector("mark")?.textContent).toBe("Policía");
    await userEvent.keyboard("{Enter}");
    expect(onSearch).toHaveBeenCalledWith("policia");
    expect(onOpenHit).toHaveBeenCalledWith(hit, "policia");
  });
});
