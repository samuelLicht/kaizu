import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { isDesktop, type DocumentSummary } from "../lib/backend";
import {
  aiAsk,
  aiCancel,
  aiInstall,
  aiStatus,
  formatBytes,
  onAiChange,
  onAnswerDelta,
  splitCitations,
  type AiStatus,
  type SetupStep,
  type Source,
} from "../lib/ai";

export interface AskEntry {
  id: number;
  question: string;
  documentId: number | null;
  answer: string;
  sources: Source[];
  notFound: boolean;
  removed: number;
  error: string | null;
  pending: boolean;
}

interface Props {
  docs: DocumentSummary[];
  scope: number | null;
  onScope: (documentId: number | null) => void;
  history: AskEntry[];
  onHistory: (update: (entries: AskEntry[]) => AskEntry[]) => void;
  onOpenSource: (source: Source) => void;
}

const STEPS: SetupStep[] = ["engine", "devices", "embed", "chat"];
const STEP_KEY: Record<SetupStep, string> = {
  engine: "ask.stepEngine",
  devices: "ask.stepDevices",
  embed: "ask.stepEmbed",
  chat: "ask.stepChat",
};

let nextRequest = 1;

/** Preguntas a los documentos con la IA local, y su instalación la primera vez. */
export function AskView({ docs, scope, onScope, history, onHistory, onOpenSource }: Props) {
  const { t } = useTranslation();
  const desktop = isDesktop();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await aiStatus());
      setStatusError(null);
    } catch (err) {
      setStatusError(String(err));
    }
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
    if (!desktop) return;
    void refresh();
    let stop: (() => void) | undefined;
    let alive = true;
    onAiChange(() => void refresh()).then((s) => (alive ? (stop = s) : s()));
    return () => {
      alive = false;
      stop?.();
    };
  }, [desktop, refresh]);

  // Mientras descarga o prepara vectores, el estado se revisa cada segundo.
  const busy = !!status && (status.setup.running || status.indexing);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => void refresh(), 1000);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  // Las respuestas llegan por partes.
  useEffect(() => {
    if (!desktop) return;
    let stop: (() => void) | undefined;
    let alive = true;
    onAnswerDelta((requestId, delta) =>
      onHistory((list) =>
        list.map((e) => (e.id === requestId && e.pending ? { ...e, answer: e.answer + delta } : e)),
      ),
    ).then((s) => (alive ? (stop = s) : s()));
    return () => {
      alive = false;
      stop?.();
    };
  }, [desktop, onHistory]);

  const asking = history.some((e) => e.pending);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const q = question.trim();
    if (!q || asking) return;
    const id = nextRequest++;
    const entry: AskEntry = {
      id,
      question: q,
      documentId: scope,
      answer: "",
      sources: [],
      notFound: false,
      removed: 0,
      error: null,
      pending: true,
    };
    onHistory((list) => [entry, ...list]);
    setQuestion("");
    try {
      const r = await aiAsk(q, scope, id);
      onHistory((list) =>
        list.map((x) =>
          x.id === id
            ? { ...x, answer: r.answer, sources: r.sources, notFound: r.notFound, removed: r.removed, pending: false }
            : x,
        ),
      );
    } catch (err) {
      onHistory((list) => list.map((x) => (x.id === id ? { ...x, error: String(err), pending: false } : x)));
    } finally {
      void refresh();
      inputRef.current?.focus();
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  async function install() {
    try {
      await aiInstall();
    } finally {
      void refresh();
    }
  }

  async function pause() {
    await aiCancel();
    void refresh();
  }

  return (
    <main className="reader ask" aria-label={t("ask.label")}>
      <div className="reader-inner">
        <p className="kicker">{t("ask.kicker")}</p>
        <h1 ref={headingRef} tabIndex={-1}>
          {t("ask.title")}
        </h1>
        <p className="reader-lead">{t("ask.lead")}</p>

        {!desktop ? (
          <p className="note">{t("ask.web")}</p>
        ) : statusError ? (
          <p className="note" role="alert">
            {statusError}
          </p>
        ) : !status ? (
          <p className="muted">{t("ask.loading")}</p>
        ) : !status.installed || status.setup.running ? (
          <Setup status={status} onInstall={() => void install()} onPause={() => void pause()} />
        ) : (
          <>
            {status.indexing && status.vectorsTotal > 0 && (
              <p className="ask-indexing" role="status">
                <span className="pulse-dot" aria-hidden="true" />
                {t("ask.indexing", { done: status.vectorsDone, total: status.vectorsTotal })}
              </p>
            )}
            {status.indexError && !status.indexing && (
              <p className="note" role="alert">
                {t("ask.indexError", { error: status.indexError })}
              </p>
            )}
            {docs.length === 0 ? (
              <p className="note">{t("ask.noDocs")}</p>
            ) : (
              <form className="ask-form" onSubmit={(e) => void send(e)}>
                <label className="field-label" htmlFor="ask-scope">
                  {t("ask.scope")}
                </label>
                <select
                  id="ask-scope"
                  className="ask-scope"
                  value={scope ?? ""}
                  onChange={(e) => onScope(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">{t("ask.scopeAll")}</option>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title}
                    </option>
                  ))}
                </select>
                <label className="field-label" htmlFor="ask-question">
                  {t("ask.question")}
                </label>
                <textarea
                  id="ask-question"
                  ref={inputRef}
                  className="ask-input"
                  rows={3}
                  maxLength={1000}
                  value={question}
                  placeholder={t("ask.placeholder")}
                  aria-describedby="ask-shortcut"
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={onKey}
                />
                <div className="ask-actions">
                  <span id="ask-shortcut" className="muted small">
                    {t("ask.shortcut")}
                  </span>
                  <button type="submit" className="primary-button" disabled={!question.trim() || asking}>
                    {asking ? t("ask.sending") : t("ask.send")}
                  </button>
                </div>
                {asking && !status.running && (
                  <p className="muted small" role="status">
                    {t("ask.starting")}
                  </p>
                )}
              </form>
            )}
          </>
        )}

        {history.length > 0 && (
          <section className="ask-history" aria-labelledby="ask-history-title">
            <div className="ask-history-head">
              <h2 id="ask-history-title">{t("ask.history")}</h2>
              {!asking && (
                <button type="button" className="ghost-button" onClick={() => onHistory(() => [])}>
                  {t("ask.clear")}
                </button>
              )}
            </div>
            <ol className="ask-list">
              {history.map((e) => (
                <li key={e.id}>
                  <Answer entry={e} docs={docs} onOpenSource={onOpenSource} />
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </main>
  );
}

function Setup({ status, onInstall, onPause }: { status: AiStatus; onInstall: () => void; onPause: () => void }) {
  const { t } = useTranslation();
  const s = status.setup;
  const pct = s.totalBytes > 0 && s.step !== "devices" ? Math.min(100, Math.round((s.doneBytes / s.totalBytes) * 100)) : null;
  const paused = !s.running && s.error === "cancelado";
  const failed = !s.running && !!s.error && !paused;
  const currentIndex = s.step ? STEPS.indexOf(s.step) : -1;

  return (
    <section className="ai-setup" aria-labelledby="ai-setup-title">
      <h2 id="ai-setup-title">{t("ask.setupTitle")}</h2>
      <p>{t("ask.setupBody")}</p>
      <dl className="ai-facts">
        <dt>{t("ask.gpu")}</dt>
        <dd>
          {status.gpu
            ? `${status.gpu.name} · ${t("ask.vram", { size: formatBytes(status.gpu.vramBytes) })}`
            : t("ask.noGpu")}
        </dd>
        <dt>{t("ask.chatModel")}</dt>
        <dd>{`${status.chat.name} · ${formatBytes(status.chat.sizeBytes)}`}</dd>
        <dt>{t("ask.embedModel")}</dt>
        <dd>{`${status.embed.name} · ${formatBytes(status.embed.sizeBytes)}`}</dd>
        <dt>{t("ask.total")}</dt>
        <dd>{formatBytes(status.downloadBytes)}</dd>
      </dl>

      {s.running ? (
        <div className="ai-progress" role="status" aria-live="polite">
          <ol className="ai-steps">
            {STEPS.map((step, i) => (
              <li key={step} data-state={i < currentIndex ? "done" : i === currentIndex ? "now" : "todo"}>
                {t(STEP_KEY[step])}
              </li>
            ))}
          </ol>
          <p className="ai-progress-line">
            {s.verifying ? t("ask.stepVerify") : s.item}
            {pct !== null && !s.verifying && (
              <span className="muted">
                {" · "}
                {t("ask.progress", { done: formatBytes(s.doneBytes), total: formatBytes(s.totalBytes) })}
              </span>
            )}
          </p>
          {pct !== null && <progress max={100} value={s.verifying ? undefined : pct} aria-label={s.item} />}
          <button type="button" className="secondary-button" onClick={onPause}>
            {t("ask.pause")}
          </button>
        </div>
      ) : (
        <>
          {paused && <p className="note">{t("ask.paused")}</p>}
          {failed && (
            <div className="note" role="alert">
              <strong>{t("ask.errorTitle")}</strong>
              <p>{s.error}</p>
            </div>
          )}
          <button type="button" className="primary-button" onClick={onInstall}>
            {paused || failed
              ? t(paused ? "ask.resume" : "ask.retry")
              : t("ask.install", { size: formatBytes(status.remainingBytes || status.downloadBytes) })}
          </button>
          <p className="muted small">{t("ask.installNote")}</p>
          {!status.usesGpu && <p className="muted small">{t("ask.cpuNote")}</p>}
        </>
      )}
    </section>
  );
}

function Answer({
  entry,
  docs,
  onOpenSource,
}: {
  entry: AskEntry;
  docs: DocumentSummary[];
  onOpenSource: (source: Source) => void;
}) {
  const { t } = useTranslation();
  const scopeTitle = entry.documentId ? docs.find((d) => d.id === entry.documentId)?.title : null;
  const parts = splitCitations(entry.answer, entry.pending ? 0 : entry.sources.length);

  return (
    <article className="ask-entry" aria-busy={entry.pending}>
      <p className="ask-question">
        {entry.question}
        {scopeTitle && <span className="ask-scope-tag">{scopeTitle}</span>}
      </p>
      {entry.error ? (
        <p className="ask-answer error" role="alert">
          {t("ask.failed", { error: entry.error })}
        </p>
      ) : entry.notFound ? (
        <p className="ask-answer muted">{t("ask.notFound")}</p>
      ) : (
        <p className="ask-answer" aria-live={entry.pending ? "polite" : undefined}>
          {parts.map((p, i) =>
            p.kind === "text" ? (
              <span key={i}>{p.text}</span>
            ) : (
              <CiteButton key={i} source={entry.sources[p.n - 1]} onOpen={onOpenSource} />
            ),
          )}
          {entry.pending && <span className="caret" aria-hidden="true" />}
        </p>
      )}
      {!entry.pending && entry.removed > 0 && (
        <p className="muted small">{t("ask.removed", { count: entry.removed })}</p>
      )}
      {!entry.pending && entry.sources.length > 0 && (
        <div className="ask-sources">
          <h3>{t("ask.sources")}</h3>
          <ul>
            {entry.sources.map((s) => (
              <li key={s.n}>
                <button
                  type="button"
                  className="source-card"
                  aria-label={t("ask.source", { n: s.n, title: s.documentTitle })}
                  onClick={() => onOpenSource(s)}
                >
                  <span className="source-head">
                    <span className="source-n">{s.n}</span>
                    <span className="source-title">{s.documentTitle}</span>
                    {s.page !== null && <span className="muted">{t("ask.page", { page: s.page })}</span>}
                  </span>
                  {s.section && <span className="source-section">{s.section}</span>}
                  <span className="source-text">{s.text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function CiteButton({ source, onOpen }: { source: Source | undefined; onOpen: (s: Source) => void }) {
  const { t } = useTranslation();
  if (!source) return null;
  return (
    <button
      type="button"
      className="cite"
      aria-label={t("ask.source", { n: source.n, title: source.documentTitle })}
      onClick={() => onOpen(source)}
    >
      {source.n}
    </button>
  );
}
