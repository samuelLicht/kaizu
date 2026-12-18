import { answer, conceptLevel, dueQueue, nextDue, preview, recall, shortInterval, shuffle } from "./cards";
import type { Card } from "./concepts";

const NOW = new Date("2026-12-18T15:00:00.000Z");

function card(id: number, extra: Partial<Card> = {}): Card {
  return {
    id,
    conceptId: 1,
    documentId: 1,
    front: "¿Qué es?",
    back: "Algo",
    state: 0,
    due: NOW.toISOString(),
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
    ...extra,
  };
}

describe("FSRS", () => {
  it("programa una tarjeta nueva y la vuelve a pedir más tarde si la sabes", () => {
    const first = answer(card(1), 3, NOW, false);
    expect(first.state).toBe(1);
    expect(first.reps).toBe(1);
    expect(first.lastReview).toBe(NOW.toISOString());
    const later = new Date(first.due);
    const second = answer({ ...first }, 3, later, false);
    expect(second.state).toBe(2);
    expect(new Date(second.due).getTime()).toBeGreaterThan(later.getTime() + 86_400_000);
  });

  it("muestra intervalos que crecen de Otra vez a Fácil", () => {
    const p = preview(card(1), NOW);
    expect(p[1].getTime()).toBeLessThan(p[3].getTime());
    expect(p[3].getTime()).toBeLessThan(p[4].getTime());
    expect(shortInterval(p[1], NOW)).toBe("1 min");
  });

  it("calcula el brillo solo con lo repasado", () => {
    expect(recall(card(1), NOW)).toBeNull();
    const done = answer(answer(card(1), 3, NOW, false), 3, new Date(NOW.getTime() + 600_000), false);
    const r = recall(done, new Date(done.due))!;
    expect(r).toBeGreaterThan(0.85);
    expect(r).toBeLessThanOrEqual(1);
    expect(conceptLevel([card(2), done], new Date(done.due))).toBeCloseTo(r);
    expect(conceptLevel([card(2)], NOW)).toBeNull();
  });

  it("arma la cola con lo vencido primero y un tope de nuevas", () => {
    const old = card(1, { state: 2, due: "2026-12-17T10:00:00.000Z", lastReview: "2026-12-10T10:00:00.000Z" });
    const future = card(2, { state: 2, due: "2026-12-20T10:00:00.000Z", lastReview: "2026-12-10T10:00:00.000Z" });
    const fresh = [card(3), card(4), card(5)];
    const q = dueQueue([future, ...fresh, old], NOW, 2);
    expect(q.map((c) => c.id)).toEqual([1, 3, 4]);
    expect(nextDue([future, old], NOW)?.toISOString()).toBe("2026-12-20T10:00:00.000Z");
  });

  it("formatea intervalos y mezcla siempre igual", () => {
    expect(shortInterval(new Date(NOW.getTime() + 3 * 86_400_000), NOW)).toBe("3 d");
    expect(shortInterval(new Date(NOW.getTime() + 90 * 60_000), NOW)).toBe("2 h");
    expect(shuffle([1, 2, 3, 4, 5], 7)).toEqual(shuffle([1, 2, 3, 4, 5], 7));
    expect(shuffle([1, 2, 3, 4, 5], 7).sort()).toEqual([1, 2, 3, 4, 5]);
  });
});
