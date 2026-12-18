import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AskEntry } from "./AskView";

const backend = vi.hoisted(() => ({ desktop: false }));
const ai = vi.hoisted(() => ({
  aiStatus: vi.fn(),
  aiInstall: vi.fn(),
  aiCancel: vi.fn(),
  aiAsk: vi.fn(),
}));

vi.mock("../lib/backend", () => ({ isDesktop: () => backend.desktop }));
vi.mock("../lib/ai", async (orig) => ({
  ...(await orig<typeof import("../lib/ai")>()),
  ...ai,
  onAiChange: () => Promise.resolve(() => {}),
  onAnswerDelta: () => Promise.resolve(() => {}),
}));

const { AskView } = await import("./AskView");

const doc = {
  id: 3,
  kind: "pdf" as const,
  title: "Redes",
  originalName: "redes.pdf",
  pageCount: 10,
  emptyPages: 0,
  sizeBytes: 1,
  importedAt: "",
  wordCount: 100,
  topSections: [],
};

const status = (installed: boolean) => ({
  gpu: { name: "NVIDIA GeForce RTX 4070 SUPER", vramBytes: 12_878_610_432 },
  ramBytes: 0,
  usesGpu: true,
  chat: { name: "Qwen3.5 9B", sizeBytes: 5_680_522_464, ready: installed },
  embed: { name: "Qwen3 Embedding 0.6B", sizeBytes: 639_150_592, ready: installed },
  engineReady: installed,
  downloadBytes: 6_379_673_056,
  remainingBytes: installed ? 0 : 6_379_673_056,
  installed,
  setup: { running: false, step: null, verifying: false, item: "", doneBytes: 0, totalBytes: 0, error: null },
  running: false,
  vectorsDone: 0,
  vectorsTotal: 0,
  indexing: false,
  indexError: null,
});

function view(history: AskEntry[] = [], onOpenSource = vi.fn()) {
  return render(
    <AskView
      docs={[doc]}
      scope={null}
      onScope={() => {}}
      history={history}
      onHistory={() => {}}
      onOpenSource={onOpenSource}
    />,
  );
}

describe("AskView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    backend.desktop = true;
  });

  it("en la web solo explica que funciona en la app", () => {
    backend.desktop = false;
    view();
    expect(screen.getByText("Preguntar funciona en la app de escritorio.")).toBeTruthy();
  });

  it("no descarga nada hasta que se pulsa el botón con el tamaño", async () => {
    ai.aiStatus.mockResolvedValue(status(false));
    ai.aiInstall.mockResolvedValue(undefined);
    const user = userEvent.setup();
    view();
    const button = await screen.findByRole("button", { name: "Descargar 6,4 GB y activar" });
    expect(screen.getByText(/RTX 4070 SUPER/)).toBeTruthy();
    expect(ai.aiInstall).not.toHaveBeenCalled();
    await user.click(button);
    expect(ai.aiInstall).toHaveBeenCalledTimes(1);
  });

  it("pregunta con Enter y muestra las citas como enlaces a la fuente", async () => {
    ai.aiStatus.mockResolvedValue(status(true));
    ai.aiAsk.mockResolvedValue({ answer: "", notFound: false, sources: [], cited: [], removed: 0 });
    const user = userEvent.setup();
    const onOpenSource = vi.fn();
    const source = {
      n: 1,
      chunkId: 9,
      documentId: 3,
      documentTitle: "Redes",
      page: 4,
      block: null,
      section: "Transporte",
      text: "El saludo de tres pasos.",
    };
    view(
      [
        {
          id: 1,
          question: "¿Cómo empieza TCP?",
          documentId: null,
          answer: "Con tres pasos [1].",
          sources: [source],
          notFound: false,
          removed: 0,
          error: null,
          pending: false,
        },
      ],
      onOpenSource,
    );
    const input = await screen.findByLabelText("Tu pregunta");
    await user.type(input, "¿Qué es UDP?{Enter}");
    expect(ai.aiAsk).toHaveBeenCalledWith("¿Qué es UDP?", null, expect.any(Number));

    const cites = screen.getAllByRole("button", { name: "Abrir fuente 1: Redes" });
    expect(cites).toHaveLength(2);
    await user.click(cites[0]!);
    expect(onOpenSource).toHaveBeenCalledWith(source);
  });
});
