import { useCallback, useEffect, useRef, useState } from "react";
import { deleteDocument, isDesktop, listDocuments, type DocumentSummary } from "./backend";
import { fileName, importOne, type ImportItem, type ImportState } from "./importer";

const SUPPORTED = /\.(pdf|docx)$/i;

export function isSupported(path: string): boolean {
  return SUPPORTED.test(path);
}

/** Documentos de la biblioteca y la fila de importaciones, una a la vez. */
export function useLibrary() {
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [loaded, setLoaded] = useState(!isDesktop());
  const [imports, setImports] = useState<ImportItem[]>([]);
  const running = useRef(false);
  const queue = useRef<ImportItem[]>([]);
  const nextKey = useRef(0);

  const refresh = useCallback(async () => {
    try {
      setDocs(await listDocuments());
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setState = useCallback((key: string, state: ImportState) => {
    setImports((items) => items.map((it) => (it.key === key ? { ...it, state } : it)));
  }, []);

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      while (queue.current.length) {
        const item = queue.current.shift()!;
        const result = await importOne(item.path, (s) => setState(item.key, s));
        if (result.phase === "done") await refresh();
      }
    } finally {
      running.current = false;
    }
  }, [refresh, setState]);

  const enqueue = useCallback(
    (paths: string[]) => {
      const items: ImportItem[] = paths.map((path) => ({
        key: `imp-${nextKey.current++}`,
        path,
        name: fileName(path),
        state: isSupported(path)
          ? { phase: "waiting" }
          : { phase: "failed", error: "Kaizu solo importa archivos PDF y DOCX" },
      }));
      setImports((current) => [...current, ...items]);
      queue.current.push(...items.filter((it) => it.state.phase === "waiting"));
      void pump();
    },
    [pump],
  );

  const clearFinished = useCallback(() => {
    setImports((items) =>
      items.filter((it) => !["done", "duplicate", "failed"].includes(it.state.phase)),
    );
  }, []);

  const remove = useCallback(
    async (id: number) => {
      await deleteDocument(id);
      await refresh();
    },
    [refresh],
  );

  return { docs, loaded, imports, enqueue, clearFinished, remove, refresh };
}
