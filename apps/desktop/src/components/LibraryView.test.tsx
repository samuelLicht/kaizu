import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DocumentSummary } from "../lib/backend";
import { LibraryView } from "./LibraryView";

const doc: DocumentSummary = {
  id: 7,
  kind: "pdf",
  title: "Redes de computadores",
  originalName: "redes.pdf",
  pageCount: 254,
  emptyPages: 0,
  sizeBytes: 1200000,
  importedAt: "2026-12-17T16:00:00Z",
  wordCount: 81234,
  topSections: [],
};

describe("LibraryView", () => {
  it("lista los documentos y pide confirmación antes de quitar uno", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    render(
      <LibraryView docs={[doc]} loaded canImport info={null} onImport={() => {}} onOpen={onOpen} onDelete={onDelete} />,
    );
    expect(screen.getByRole("heading", { name: "1 documento" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Abrir Redes de computadores" }));
    expect(onOpen).toHaveBeenCalledWith(7);

    await user.click(screen.getByRole("button", { name: "Quitar Redes de computadores de la biblioteca" }));
    expect(onDelete).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Sí, quitarlo" }));
    expect(onDelete).toHaveBeenCalledWith(7);
  });
});
