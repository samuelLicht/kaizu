import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  split: number;
  onChange: (split: number) => void;
  onReset: () => void;
  containerRef: React.RefObject<HTMLElement | null>;
}

const STEP = 0.02;

export function Separator({ split, onChange, onReset, containerRef }: Props) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState(false);
  const pointerId = useRef<number | null>(null);

  function toSplit(clientX: number): number | null {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return null;
    return (clientX - box.left) / box.width;
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    pointerId.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging(true);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging || pointerId.current !== e.pointerId) return;
    const next = toSplit(e.clientX);
    if (next !== null) onChange(next);
  }

  function stop(e: PointerEvent<HTMLDivElement>) {
    if (pointerId.current !== e.pointerId) return;
    pointerId.current = null;
    setDragging(false);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = {
      ArrowLeft: split - STEP,
      ArrowRight: split + STEP,
      Home: 0,
      End: 1,
    };
    const next = moves[e.key];
    if (next !== undefined) {
      e.preventDefault();
      onChange(next);
    } else if (e.key === "Enter") {
      e.preventDefault();
      onReset();
    }
  }

  return (
    <div
      className="separator"
      role="separator"
      aria-orientation="vertical"
      aria-label={t("separator.label")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(split * 100)}
      tabIndex={0}
      data-dragging={dragging}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    />
  );
}
