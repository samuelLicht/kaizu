import { Fragment, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { StoredBlock } from "../lib/backend";
import type { Concept } from "../lib/concepts";
import { highlight, searchTerms } from "../lib/highlight";
import type { Target } from "./PdfPages";

interface Props {
  blocks: StoredBlock[];
  query: string;
  target: Target | null;
  /** Conceptos que nacen en cada bloque, para marcarlos al margen. */
  starts?: Map<number, Concept[]>;
  onStar?: (conceptId: number) => void;
}

function Text({ text, terms }: { text: string; terms: string[] }) {
  const parts = useMemo(() => highlight(text, terms), [text, terms]);
  return (
    <>
      {parts.map((p, i) => (p.mark ? <mark key={i}>{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>))}
    </>
  );
}

/** El documento como texto corrido, cómodo para leer de noche y para copiar. */
export function BlockText({ blocks, query, target, starts, onStar }: Props) {
  const { t } = useTranslation();
  const terms = useMemo(() => searchTerms(query), [query]);
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!target) return;
    const id = target.block !== undefined ? `blk-${target.block}` : target.page ? `pg-${target.page}` : null;
    const el = id ? holder.current?.querySelector<HTMLElement>(`#${id}`) : null;
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  }, [target]);

  if (blocks.length === 0) return <p className="muted">{t("reader.emptyText")}</p>;

  let lastPage: number | null = null;
  return (
    <div className="block-text" ref={holder}>
      {blocks.map((b, i) => {
        const pageMark =
          b.page !== null && b.page !== lastPage ? (
            <p className="page-mark" id={`pg-${b.page}`}>
              {t("reader.page", { page: b.page })}
            </p>
          ) : null;
        lastPage = b.page ?? lastPage;
        const id = `blk-${i}`;
        const body = <Text text={b.text} terms={terms} />;
        let el;
        if (b.kind === "heading") {
          const level = Math.min(Math.max(b.level ?? 1, 1), 4);
          el =
            level === 1 ? (
              <h2 id={id}>{body}</h2>
            ) : level === 2 ? (
              <h3 id={id}>{body}</h3>
            ) : (
              <h4 id={id}>{body}</h4>
            );
        } else {
          el = (
            <p id={id} className={b.kind === "paragraph" ? undefined : `blk-${b.kind}`}>
              {body}
            </p>
          );
        }
        const born = starts?.get(i);
        return (
          <Fragment key={i}>
            {pageMark}
            {born && born.length > 0 && (
              <div className="block-stars">
                {born.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="block-star"
                    disabled={!onStar}
                    aria-label={t("reader.showStar", { name: c.name })}
                    onClick={() => onStar?.(c.id)}
                  >
                    <span className="star-glyph" aria-hidden="true" />
                    {c.name}
                  </button>
                ))}
              </div>
            )}
            {el}
          </Fragment>
        );
      })}
    </div>
  );
}
