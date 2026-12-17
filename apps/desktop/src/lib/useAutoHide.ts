import { useEffect, useState } from "react";

/** Distancia desde el borde superior que vuelve a mostrar la barra. */
const REVEAL_PX = 56;
const HIDE_AFTER_MS = 2500;

/** La barra superior se esconde sola cuando el puntero se aleja de ella. */
export function useAutoHide(pinned: boolean): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (pinned) {
      setHidden(false);
      return;
    }
    let timer = window.setTimeout(() => setHidden(true), HIDE_AFTER_MS);
    function onMove(e: PointerEvent) {
      window.clearTimeout(timer);
      if (e.clientY <= REVEAL_PX) {
        setHidden(false);
      } else {
        timer = window.setTimeout(() => setHidden(true), HIDE_AFTER_MS);
      }
    }
    window.addEventListener("pointermove", onMove);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
    };
  }, [pinned]);

  return hidden;
}
