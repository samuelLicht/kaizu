import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DocumentSummary } from "../lib/backend";
import type { ConceptJob } from "../lib/concepts";
import { documentPlanets } from "../lib/planets";
import { PlanetPanel } from "./PlanetPanel";

const doc: DocumentSummary = {
  id: 2,
  kind: "pdf",
  title: "1984",
  originalName: "1984.pdf",
  pageCount: 230,
  emptyPages: 0,
  sizeBytes: 900000,
  importedAt: "2026-12-18T16:00:00Z",
  wordCount: 100000,
  topSections: [],
};
const [planet] = documentPlanets([doc]);

function ai(job: ConceptJob | undefined, extra: Partial<Parameters<typeof PlanetPanel>[0]["ai"] & object> = {}) {
  return {
    ready: true,
    concepts: [],
    pending: 0,
    job,
    available: {},
    onPropose: vi.fn(),
    onPause: vi.fn(),
    onReview: vi.fn(),
    onOpenGuide: vi.fn(),
    onSetupAi: vi.fn(),
    ...extra,
  };
}

describe("PlanetPanel con conceptos", () => {
  it("ofrece instalar la IA si falta", async () => {
    const user = userEvent.setup();
    const a = ai(undefined, { ready: false });
    render(<PlanetPanel planet={planet!} isExample={false} onClose={() => {}} onRead={() => {}} ai={a} />);
    await user.click(screen.getByRole("button", { name: "Instalar la IA local" }));
    expect(a.onSetupAi).toHaveBeenCalled();
  });

  it("muestra el avance, deja pausar y revisar lo propuesto", async () => {
    const user = userEvent.setup();
    const a = ai({ documentId: 2, status: "running", nextPart: 2, totalParts: 8, error: null }, { pending: 5 });
    render(<PlanetPanel planet={planet!} isExample={false} onClose={() => {}} onRead={() => {}} ai={a} />);
    expect(screen.getByText("Leyendo la parte 3 de 8…")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("25");
    await user.click(screen.getByRole("button", { name: "Revisar 5 propuestas" }));
    expect(a.onReview).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Pausar" }));
    expect(a.onPause).toHaveBeenCalled();
  });

  it("abre solo las guías que ya tienen contenido", async () => {
    const user = userEvent.setup();
    const a = ai({ documentId: 2, status: "done", nextPart: 8, totalParts: 8, error: null }, { available: { summary: true } });
    render(<PlanetPanel planet={planet!} isExample={false} onClose={() => {}} onRead={() => {}} ai={a} />);
    await user.click(screen.getByRole("button", { name: /Resumen/ }));
    expect(a.onOpenGuide).toHaveBeenCalledWith("summary");
    await user.click(screen.getByRole("button", { name: /Tarjetas de repaso/ }));
    expect(a.onOpenGuide).toHaveBeenCalledTimes(1);
  });

  it("propone tarjetas cuando hay conceptos y deja repasar las que tocan", async () => {
    const user = userEvent.setup();
    const cards = {
      count: 6,
      due: 4,
      pending: 2,
      job: undefined,
      onPropose: vi.fn(),
      onPause: vi.fn(),
      onReviewProposals: vi.fn(),
      onStudy: vi.fn(),
    };
    const concept = { id: 1, documentId: 2, name: "Neolengua" } as never;
    const a = ai({ documentId: 2, status: "done", nextPart: 8, totalParts: 8, error: null }, { concepts: [concept], cards });
    render(<PlanetPanel planet={planet!} isExample={false} onClose={() => {}} onRead={() => {}} ai={a} />);
    expect(screen.getByText("6 tarjetas · 4 para hoy")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Repasar 4" }));
    expect(cards.onStudy).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Revisar 2 tarjetas" }));
    expect(cards.onReviewProposals).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Proponer más tarjetas" }));
    expect(cards.onPropose).toHaveBeenCalled();
  });
});
