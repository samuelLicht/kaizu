import { fsrs, generatorParameters, Rating, type Card as FsrsCard, type Grade } from "ts-fsrs";
import type { Card, Schedule } from "./concepts";

/** Probabilidad de recordar que se busca al programar (la de FSRS por defecto). */
export const RETENTION = 0.9;
/** Tarjetas nuevas que entran por día, para no llenar el primer repaso. */
export const NEW_PER_DAY = 20;
/** Por debajo de esto, un concepto se está olvidando. */
export const FORGETTING = 0.7;

export type Answer = 1 | 2 | 3 | 4;
export const ANSWERS: Answer[] = [1, 2, 3, 4];

const scheduler = fsrs(generatorParameters({ request_retention: RETENTION, enable_fuzz: true }));
const exact = fsrs(generatorParameters({ request_retention: RETENTION, enable_fuzz: false }));

export function toFsrs(c: Schedule): FsrsCard {
  return {
    due: new Date(c.due),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsedDays,
    scheduled_days: c.scheduledDays,
    learning_steps: c.learningSteps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.lastReview ? new Date(c.lastReview) : undefined,
  };
}

export function fromFsrs(c: FsrsCard): Schedule {
  return {
    state: c.state,
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsedDays: c.elapsed_days,
    scheduledDays: c.scheduled_days,
    learningSteps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    lastReview: c.last_review ? c.last_review.toISOString() : null,
  };
}

/** El estado de la tarjeta después de responder. */
export function answer(card: Schedule, rating: Answer, now = new Date(), fuzz = true): Schedule {
  const s = fuzz ? scheduler : exact;
  return fromFsrs(s.next(toFsrs(card), now, rating as Grade).card);
}

/** Cuándo volvería la tarjeta con cada respuesta, para mostrarlo en los botones. */
export function preview(card: Schedule, now = new Date()): Record<Answer, Date> {
  const r = exact.repeat(toFsrs(card), now);
  return {
    1: r[Rating.Again].card.due,
    2: r[Rating.Hard].card.due,
    3: r[Rating.Good].card.due,
    4: r[Rating.Easy].card.due,
  };
}

/** Probabilidad de recordar hoy, de 0 a 1; null si nunca se repasó. */
export function recall(card: Schedule, now = new Date()): number | null {
  if (card.state === 0 || !card.lastReview) return null;
  const r = exact.get_retrievability(toFsrs(card), now, false);
  return Math.max(0, Math.min(1, r));
}

/** El brillo de una estrella: el promedio de sus tarjetas ya repasadas. */
export function conceptLevel(cards: Schedule[], now = new Date()): number | null {
  const values = cards.map((c) => recall(c, now)).filter((r): r is number => r !== null);
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/** Las tarjetas que tocan ahora: las vencidas primero y luego unas nuevas. */
export function dueQueue(cards: Card[], now = new Date(), newLimit = NEW_PER_DAY): Card[] {
  const t = now.getTime();
  const due = cards
    .filter((c) => c.state !== 0 && new Date(c.due).getTime() <= t)
    .sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime());
  const fresh = cards.filter((c) => c.state === 0).slice(0, Math.max(0, newLimit));
  return [...due, ...fresh];
}

/** La próxima vez que vence algo, para decir cuándo volver. */
export function nextDue(cards: Card[], now = new Date()): Date | null {
  const t = now.getTime();
  const future = cards
    .filter((c) => c.state !== 0)
    .map((c) => new Date(c.due).getTime())
    .filter((d) => d > t);
  return future.length ? new Date(Math.min(...future)) : null;
}

/** "10 min", "3 h", "4 d", "2 mes": el intervalo hasta una fecha, corto. */
export function shortInterval(to: Date, now = new Date()): string {
  const min = Math.max(1, Math.round((to.getTime() - now.getTime()) / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d} d`;
  const m = Math.round(d / 30);
  if (m < 12) return `${m} mes`;
  return `${Math.round(d / 365)} a`;
}

/** Mezcla para las preguntas de práctica, siempre igual con la misma semilla. */
export function shuffle<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let x = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 1103515245 + 12345) % 2147483648;
    const j = x % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
