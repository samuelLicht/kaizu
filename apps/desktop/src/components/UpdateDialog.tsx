import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isDesktop } from "../lib/backend";
import {
  NO_FOLDER,
  checkForUpdate,
  onUpdateProgress,
  pickFolder,
  setUpdateFolder,
  startUpdate,
  updateStatus,
  type UpdateCheck,
  type UpdateProgress,
} from "../lib/update";

interface Props {
  onClose: () => void;
}

type View =
  | { kind: "web" }
  | { kind: "checking" }
  | { kind: "noFolder"; error?: string }
  | { kind: "error"; message: string }
  | { kind: "ready"; check: UpdateCheck }
  | { kind: "progress"; progress: UpdateProgress };

const CLONE = "git clone https://github.com/samuelLicht/kaizu.git";

/** Ventana para traer la versión nueva desde GitHub. */
export function UpdateDialog({ onClose }: Props) {
  const { t } = useTranslation();
  const [view, setView] = useState<View>(() => (isDesktop() ? { kind: "checking" } : { kind: "web" }));
  const headingRef = useRef<HTMLHeadingElement>(null);

  const check = useCallback(async () => {
    setView({ kind: "checking" });
    try {
      setView({ kind: "ready", check: await checkForUpdate() });
    } catch (err) {
      const message = String(err);
      setView(message === NO_FOLDER ? { kind: "noFolder" } : { kind: "error", message });
    }
  }, []);

  useEffect(() => {
    headingRef.current?.focus();
    if (!isDesktop()) return;
    let unlisten: (() => void) | undefined;
    let alive = true;
    onUpdateProgress((progress) => alive && setView({ kind: "progress", progress })).then((u) => (unlisten = u));
    // Si ya había una actualización en curso, se muestra en vez de revisar otra vez.
    updateStatus()
      .then((p) => {
        if (!alive) return;
        if (p.running || p.error) setView({ kind: "progress", progress: p });
        else check();
      })
      .catch(() => {
        if (alive) check();
      });
    return () => {
      alive = false;
      unlisten?.();
    };
  }, [check]);

  async function chooseFolder() {
    const folder = await pickFolder();
    if (!folder) return;
    try {
      await setUpdateFolder(folder);
      await check();
    } catch (err) {
      setView({ kind: "noFolder", error: String(err) });
    }
  }

  async function begin() {
    try {
      await startUpdate();
    } catch (err) {
      setView({ kind: "error", message: String(err) });
    }
  }

  const running = view.kind === "progress" && view.progress.running;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-title"
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <h2 id="update-title" ref={headingRef} tabIndex={-1}>
          {t("update.title")}
        </h2>

        <div className="modal-body" aria-live="polite">
          {view.kind === "web" && <p>{t("update.webOnly")}</p>}

          {view.kind === "checking" && (
            <p className="with-spinner">
              <span className="spinner" aria-hidden="true" />
              {t("update.checking")}
            </p>
          )}

          {view.kind === "noFolder" && (
            <>
              <p>{t("update.noFolder")}</p>
              <pre className="code">{CLONE}</pre>
              <p className="muted">{t("update.noFolderHint")}</p>
              {view.error && <p className="error-text">{view.error}</p>}
            </>
          )}

          {view.kind === "error" && <p className="error-text">{view.message}</p>}

          {view.kind === "ready" &&
            (view.check.behind === 0 && view.check.pendingBuild ? (
              <>
                <p>
                  {t("update.notInstalled", { folder: view.check.folderVersion, installed: view.check.installed })}
                </p>
                {view.check.dirty && <p className="warning-text">{t("update.dirty")}</p>}
                {!view.check.dirty && <p className="muted">{t("update.howLong")}</p>}
              </>
            ) : view.check.behind === 0 ? (
              <p>{t("update.upToDate")}</p>
            ) : (
              <>
                <p>
                  {t("update.available", { count: view.check.behind })}
                  {view.check.summary && `: ${view.check.summary}`}.
                </p>
                {view.check.dirty && <p className="warning-text">{t("update.dirty")}</p>}
                {view.check.dev && <p className="muted">{t("update.dev")}</p>}
                {!view.check.dirty && !view.check.dev && <p className="muted">{t("update.howLong")}</p>}
              </>
            ))}

          {view.kind === "progress" && (
            <>
              <p className={view.progress.running ? "with-spinner" : undefined}>
                {view.progress.running && <span className="spinner" aria-hidden="true" />}
                {view.progress.step || t("update.starting")}
              </p>
              {view.progress.running && view.progress.line && <p className="log-line">{view.progress.line}</p>}
              {view.progress.error && <p className="error-text">{view.progress.error}</p>}
            </>
          )}

          {view.kind === "ready" && <p className="folder-line">{t("update.folder", { folder: view.check.folder })}</p>}
        </div>

        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            {running ? t("update.background") : t("update.close")}
          </button>
          {view.kind === "ready" && (
            <button type="button" className="secondary-button" onClick={chooseFolder}>
              {t("update.changeFolder")}
            </button>
          )}
          {(view.kind === "error" || (view.kind === "progress" && view.progress.error)) && (
            <button type="button" className="secondary-button" onClick={check}>
              {t("update.retry")}
            </button>
          )}
          {view.kind === "noFolder" && (
            <button type="button" className="primary-button" onClick={chooseFolder}>
              {t("update.chooseFolder")}
            </button>
          )}
          {view.kind === "ready" && (view.check.behind > 0 || view.check.pendingBuild) && (
            <button type="button" className="primary-button" disabled={view.check.dirty} onClick={begin}>
              {view.check.behind > 0
                ? t("update.start")
                : t("update.install", { folder: view.check.folderVersion })}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
