import { useEffect, useRef, useState, type RefObject } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { documentBytes } from "../lib/backend";
import { openPdf, type OpenedPdf } from "../lib/pdf";

export interface Target {
  page?: number;
  block?: number;
  /** Cambia en cada salto, para repetir el mismo destino. */
  seq: number;
}

interface Props {
  documentId: number;
  night: boolean;
  target: Target | null;
  scrollRoot: RefObject<HTMLDivElement | null>;
  onPage: (page: number, pages: number) => void;
  onError: (message: string) => void;
}

/** Ancho máximo de una página en pantalla, en píxeles CSS. */
const MAX_WIDTH = 920;

/**
 * Muestra el PDF página por página. Solo se dibujan las páginas cerca de la
 * vista; las que quedan lejos se borran para no llenar la memoria.
 */
export function PdfPages({ documentId, night, target, scrollRoot, onPage, onError }: Props) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.414);
  const [width, setWidth] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  const tasks = useRef(new Map<number, RenderTask>());
  const drawn = useRef(new Map<number, number>());

  // Abre el documento.
  useEffect(() => {
    let alive = true;
    let opened: OpenedPdf | null = null;
    documentBytes(documentId)
      .then(openPdf)
      .then(async (o) => {
        opened = o;
        if (!alive) return o.close();
        const d = o.doc;
        const first = await d.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        setRatio(vp.height / vp.width);
        setDoc(d);
      })
      .catch((e: unknown) => alive && onError(typeof e === "string" ? e : String((e as Error)?.message ?? e)));
    return () => {
      alive = false;
      tasks.current.forEach((t) => t.cancel());
      tasks.current.clear();
      drawn.current.clear();
      void opened?.close();
    };
  }, [documentId, onError]);

  // Ancho disponible.
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(MAX_WIDTH, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Dibuja las páginas visibles y borra las lejanas.
  useEffect(() => {
    const root = scrollRoot.current;
    const el = holder.current;
    if (!doc || !root || !el || width === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    async function draw(n: number, box: HTMLElement) {
      if (!doc || drawn.current.get(n) === width || tasks.current.has(n)) return;
      const canvas = box.querySelector("canvas");
      if (!canvas) return;
      try {
        const page = await doc.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: (width / base.width) * dpr });
        const off = document.createElement("canvas");
        off.width = Math.floor(viewport.width);
        off.height = Math.floor(viewport.height);
        const task = page.render({ canvas: off, viewport });
        tasks.current.set(n, task);
        await task.promise;
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.getContext("2d")?.drawImage(off, 0, 0);
        box.style.aspectRatio = `${base.width} / ${base.height}`;
        drawn.current.set(n, width);
      } catch {
        // Cancelada al salir de la vista, o una página dañada: se deja en blanco.
      } finally {
        tasks.current.delete(n);
      }
    }

    function release(n: number, box: HTMLElement) {
      tasks.current.get(n)?.cancel();
      const canvas = box.querySelector("canvas");
      if (canvas && drawn.current.has(n)) {
        canvas.width = 0;
        canvas.height = 0;
        drawn.current.delete(n);
      }
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const box = entry.target as HTMLElement;
          const n = Number(box.dataset.page);
          if (entry.isIntersecting) void draw(n, box);
          else release(n, box);
        }
      },
      { root, rootMargin: "1200px 0px" },
    );
    el.querySelectorAll<HTMLElement>(".pdf-page").forEach((box) => io.observe(box));
    return () => io.disconnect();
  }, [doc, width, scrollRoot]);

  // Página actual según el scroll.
  useEffect(() => {
    const root = scrollRoot.current;
    if (!doc || !root) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const line = root.getBoundingClientRect().top + root.clientHeight * 0.3;
        const boxes = holder.current?.querySelectorAll<HTMLElement>(".pdf-page") ?? [];
        for (const box of boxes) {
          if (box.getBoundingClientRect().bottom > line) {
            onPage(Number(box.dataset.page), doc.numPages);
            return;
          }
        }
      });
    };
    onScroll();
    root.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener("scroll", onScroll);
    };
  }, [doc, scrollRoot, onPage]);

  // Saltar a una página.
  useEffect(() => {
    if (!doc || !target?.page) return;
    const box = holder.current?.querySelector<HTMLElement>(`[data-page="${target.page}"]`);
    box?.scrollIntoView({ block: "start" });
  }, [doc, target]);

  return (
    <div className="pdf-pages" ref={holder} data-night={night}>
      {doc &&
        Array.from({ length: doc.numPages }, (_, i) => (
          <div
            key={i + 1}
            className="pdf-page"
            data-page={i + 1}
            style={{ aspectRatio: `1 / ${ratio}`, width: width || undefined }}
          >
            <canvas aria-hidden="true" />
          </div>
        ))}
    </div>
  );
}
