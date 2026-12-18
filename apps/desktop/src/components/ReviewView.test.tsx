import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DocumentSummary } from "../lib/backend";
import type { Card, Concept } from "../lib/concepts";
import { ReviewView } from "./ReviewView";
import { CardReview } from "./CardReview";

const NOW = new Date("2026-12-18T15:00:00.000Z");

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

const concept: Concept = {
  id: 7,
  documentId: 2,
  chapter: "Primera parte",
  name: "Doblepensar",
  summary: "Sostener dos ideas opuestas a la vez.",
  sources: [],
  createdAt: "2026-12-18T10:00:00Z",
} as unknown as Concept;

function card(id: number, extra: Partial<Card> = {}): Card {
  return {
    id,
    conceptId: 7,
    documentId: 2,
    front: `Pregunta ${id}`,
    back: `Respuesta ${id}`,
    state: 0,
    due: NOW.toISOString(),
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
    ...extra,
  };
}

function view(cards: Card[], onAnswer = vi.fn().mockResolvedValue(undefined)) {
  return render(
    <ReviewView
      cards={cards}
      concepts={[concept]}
      docs={[doc]}
      proposals={[]}
      scope={null}
      onScope={vi.fn()}
      now={NOW}
      onAnswer={onAnswer}
      onOpenStar={vi.fn()}
      onReviewProposals={vi.fn()}
    />,
  );
}

describe("ReviewView", () => {
  it("repasa con el teclado: espacio muestra, un número califica", async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    view([card(1), card(2)], onAnswer);
    expect(screen.getByRole("heading", { name: "2 tarjetas para hoy" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Empezar el repaso" }));
    expect(screen.getByRole("heading", { name: "Pregunta 1" })).toBeTruthy();
    expect(screen.queryByText("Respuesta 1")).toBeNull();
    await user.keyboard(" ");
    expect(screen.getByText("Respuesta 1")).toBeTruthy();
    await user.keyboard("3");
    expect(onAnswer).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), 3);
    expect(screen.getByRole("heading", { name: "Pregunta 2" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /^Mostrar respuesta/ }));
    await user.click(screen.getByRole("button", { name: /^Fácil/ }));
    expect(onAnswer).toHaveBeenLastCalledWith(expect.objectContaining({ id: 2 }), 4);
    expect(screen.getByRole("heading", { name: "Repasaste 2 tarjetas" })).toBeTruthy();
  });

  it("vuelve a poner al final una tarjeta fallada", async () => {
    const user = userEvent.setup();
    view([card(1)]);
    await user.click(screen.getByRole("button", { name: "Empezar el repaso" }));
    await user.keyboard(" ");
    await user.keyboard("1");
    expect(screen.getByRole("heading", { name: "Pregunta 1" })).toBeTruthy();
  });

  it("sin tarjetas lo dice y muestra los conceptos que se olvidan", () => {
    const old = card(3, {
      state: 2,
      stability: 1,
      difficulty: 5,
      due: "2026-12-30T10:00:00.000Z",
      lastReview: "2026-11-01T10:00:00.000Z",
      reps: 3,
    });
    view([old]);
    expect(screen.getByRole("heading", { name: "Nada pendiente por hoy" })).toBeTruthy();
    expect(screen.getByText("Conceptos que se te están olvidando")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Doblepensar" })).toBeTruthy();
  });
});

describe("CardReview", () => {
  it("aprueba la tarjeta con lo editado", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue(1);
    render(
      <CardReview
        doc={doc}
        proposals={[{ id: 9, documentId: 2, conceptId: 7, conceptName: "Doblepensar", front: "¿Qué es?", back: "Algo" }]}
        job={undefined}
        onApprove={onApprove}
        onReject={vi.fn()}
        onBack={vi.fn()}
      />,
    );
    const back = screen.getByLabelText("Respuesta");
    await user.clear(back);
    await user.type(back, "Creer dos cosas opuestas");
    await user.click(screen.getByRole("button", { name: "Aprobar la tarjeta ¿Qué es?" }));
    expect(onApprove).toHaveBeenCalledWith(9, "¿Qué es?", "Creer dos cosas opuestas");
  });
});
