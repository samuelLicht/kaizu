import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { handle, resetDemo } from "./backend";
import type { SearchHit } from "../lib/backend";
import type { ConceptsState } from "../lib/concepts";

describe("núcleo de la demo", () => {
  beforeEach(resetDemo);

  it("busca sin tildes y marca lo encontrado", async () => {
    const hits = (await handle("search_documents", { query: "celula", limit: 5 })) as SearchHit[];
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.snippet).toMatch(/\uE000[cC]élula\uE001/);
    expect(hits.every((h) => h.documentId === 2)).toBe(true);
  });

  it("aprueba propuestas y guarda repasos en memoria", async () => {
    const before = (await handle("concepts_state", {})) as ConceptsState;
    const p = before.cardProposals[0]!;
    await handle("card_proposal_approve", { id: p.id, front: "¿Pregunta?", back: "Respuesta", now: new Date().toISOString() });
    const after = (await handle("concepts_state", {})) as ConceptsState;
    expect(after.cards.length).toBe(before.cards.length + 1);
    expect(after.cardProposals.length).toBe(before.cardProposals.length - 1);
    await expect(handle("concepts_propose", { documentId: 1 })).rejects.toThrow(/no tiene IA/);
  });
});

describe("App en la demo web", () => {
  beforeEach(() => {
    resetDemo();
    vi.stubEnv("VITE_DEMO", "1");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("muestra los planetas de ejemplo, sus estrellas y el repaso", async () => {
    const user = userEvent.setup();
    render(<App />);
    const planet = await screen.findByRole("button", { name: /^Abrir Redes de computadores: lo esencial/ });
    expect(screen.getByText(/Demo web con documentos de ejemplo/)).toBeTruthy();
    await user.click(planet);
    const panel = screen.getByRole("complementary", { name: "Redes de computadores: lo esencial" });
    expect(within(panel).getByText(/En la demo web no hay IA/)).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /^Repasar \d+$/ })).toBeTruthy();
    await user.click(within(panel).getByRole("button", { name: /^Repasar \d+$/ }));
    expect(screen.getByRole("heading", { name: /tarjetas para hoy/ })).toBeTruthy();
    expect(screen.getByText("Conceptos que se te están olvidando")).toBeTruthy();
  });
});
