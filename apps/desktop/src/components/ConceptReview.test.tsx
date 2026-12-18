import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DocumentSummary } from "../lib/backend";
import type { Proposal } from "../lib/concepts";
import { ConceptReview } from "./ConceptReview";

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

const proposal = (id: number, name: string): Proposal => ({
  id,
  documentId: 2,
  part: 0,
  chapter: "Primera parte",
  name,
  summary: `Definición de ${name}`,
  pages: [4, 6],
  chunkIds: [1],
});

describe("ConceptReview", () => {
  it("aprueba lo editado, descarta y abre la página de origen", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue(1);
    const onReject = vi.fn().mockResolvedValue(undefined);
    const onOpenPage = vi.fn();
    render(
      <ConceptReview
        doc={doc}
        proposals={[proposal(1, "Doblepensar"), proposal(2, "Neolengua")]}
        job={undefined}
        onApprove={onApprove}
        onReject={onReject}
        onOpenPage={onOpenPage}
        onBack={() => {}}
      />,
    );

    const names = screen.getAllByRole("textbox", { name: "Nombre del concepto" });
    await user.clear(names[0]!);
    await user.type(names[0]!, "Doblepiensa");
    await user.click(screen.getByRole("button", { name: "Aprobar Doblepiensa" }));
    expect(onApprove).toHaveBeenCalledWith(1, "Doblepiensa", "Definición de Doblepensar");

    await user.click(screen.getByRole("button", { name: "Descartar Neolengua" }));
    expect(onReject).toHaveBeenCalledWith(2);

    await user.click(screen.getAllByRole("button", { name: "Página 6" })[0]!);
    expect(onOpenPage).toHaveBeenCalledWith(6);
  });

  it("muestra el error de una propuesta sin perder las demás", async () => {
    const user = userEvent.setup();
    render(
      <ConceptReview
        doc={doc}
        proposals={[proposal(1, "Doblepensar")]}
        job={undefined}
        onApprove={vi.fn().mockRejectedValue("ya existe un concepto con ese nombre")}
        onReject={vi.fn()}
        onOpenPage={() => {}}
        onBack={() => {}}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Aprobar Doblepensar" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ya existe");
  });
});
