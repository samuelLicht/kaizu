import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import type { SearchHit } from "../lib/backend";
import { snippetParts } from "../lib/highlight";

export interface Command {
  id: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  run: () => void;
}

interface Props {
  commands: Command[];
  onClose: () => void;
  /** Busca en los documentos mientras se escribe. */
  onSearch?: (query: string) => Promise<SearchHit[]>;
  onOpenHit?: (hit: SearchHit, query: string) => void;
}

/** Quita tildes y mayúsculas para buscar "busqueda" y encontrar "Búsqueda". */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

export function filterCommands(commands: Command[], query: string): Command[] {
  const q = normalize(query.trim());
  if (!q) return commands;
  return commands.filter((c) => normalize(c.label).includes(q));
}

type Option =
  | { type: "command"; id: string; command: Command }
  | { type: "hit"; id: string; hit: SearchHit };

export function CommandPalette({ commands, onClose, onSearch, onOpenHit }: Props) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const found = useMemo(() => filterCommands(commands, query), [commands, query]);

  const options = useMemo<Option[]>(
    () => [
      ...found.map((command) => ({ type: "command" as const, id: command.id, command })),
      ...hits.map((hit, i) => ({ type: "hit" as const, id: `hit-${i}`, hit })),
    ],
    [found, hits],
  );

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    const q = query.trim();
    if (!onSearch || q.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      onSearch(q)
        .then((h) => alive && setHits(h))
        .catch(() => alive && setHits([]))
        .finally(() => alive && setSearching(false));
    }, 140);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, onSearch]);

  function choose(option: Option | undefined) {
    if (!option) return;
    if (option.type === "command") {
      if (option.command.disabled) return;
      onClose();
      option.command.run();
    } else {
      onClose();
      onOpenHit?.(option.hit, query.trim());
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (options.length ? (i + 1) % options.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (options.length ? (i - 1 + options.length) % options.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(options[active]);
    } else if (e.key === "Tab") {
      // La paleta es modal: el foco se queda en el campo.
      e.preventDefault();
    }
  }

  const activeId = options[active] ? `${listId}-${options[active].id}` : undefined;
  const showEmpty = options.length === 0 && !searching;

  return (
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label={t("palette.label")} onKeyDown={onKeyDown}>
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-label={t("palette.placeholder")}
          placeholder={t("palette.placeholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        {showEmpty ? (
          <p className="palette-empty">{t("palette.empty")}</p>
        ) : (
          <ul id={listId} role="listbox" aria-busy={searching || undefined}>
            {options.map((o, i) => {
              const first = o.type === "hit" && (i === 0 || options[i - 1]?.type !== "hit");
              return (
                <li
                  key={o.id}
                  id={`${listId}-${o.id}`}
                  role="option"
                  aria-selected={i === active}
                  aria-disabled={(o.type === "command" && o.command.disabled) || undefined}
                  data-group-start={first || undefined}
                  data-group-label={first ? t("palette.documents") : undefined}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(o)}
                >
                  {o.type === "command" ? (
                    <>
                      <span>{o.command.label}</span>
                      {o.command.hint && <span className="hint">{o.command.hint}</span>}
                    </>
                  ) : (
                    <span className="palette-hit">
                      <span className="palette-hit-head">
                        <span>{o.hit.documentTitle}</span>
                        {o.hit.page !== null && <span className="hint">{t("palette.page", { page: o.hit.page })}</span>}
                      </span>
                      <span className="palette-hit-snippet">
                        {snippetParts(o.hit.snippet).map((p, j) =>
                          p.mark ? <mark key={j}>{p.text}</mark> : <span key={j}>{p.text}</span>,
                        )}
                      </span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {searching && options.length === 0 && <p className="palette-empty">{t("palette.searching")}</p>}
      </div>
    </div>
  );
}
