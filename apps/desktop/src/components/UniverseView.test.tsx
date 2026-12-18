import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SKY, type Planet } from "../lib/planets";
import { UniverseView } from "./UniverseView";

const planets: Planet[] = [
  { id: "a", name: "Redes", hue: "violeta", modules: [], concepts: 0, weight: 10 },
  { id: "b", name: "Cálculo", hue: "turquesa", modules: [], concepts: 0, weight: 5 },
];

function setup(onSelect = vi.fn()) {
  // Sin animación, para que el cambio de vista sea inmediato.
  window.matchMedia = ((q: string) => ({
    matches: q.includes("reduced-motion"),
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  const view = render(
    <UniverseView
      planets={planets}
      isExample={false}
      selectedId={null}
      onSelect={onSelect}
      onShowExample={vi.fn()}
      onHideExample={vi.fn()}
      canImport
      onImport={vi.fn()}
    />,
  );
  const map = view.container.querySelector(".universe-map")!;
  return { map, onSelect };
}

const whole = `0 0 ${SKY.width} ${SKY.height}`;

describe("UniverseView, acercar y mover", () => {
  it("acerca con el botón y vuelve a la vista entera", async () => {
    const user = userEvent.setup();
    const { map } = setup();
    expect(map.getAttribute("viewBox")).toBe(whole);
    expect((screen.getByRole("button", { name: /Alejar/ }) as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: /Acercar/ }));
    const [, , w] = map.getAttribute("viewBox")!.split(" ").map(Number);
    expect(w).toBeCloseTo(SKY.width / 1.5);

    await user.click(screen.getByRole("button", { name: /Ver todo el universo/ }));
    expect(map.getAttribute("viewBox")).toBe(whole);
  });

  it("responde a las teclas + y 0", () => {
    const { map } = setup();
    const section = screen.getByRole("region", { name: "Universo de conceptos" });
    fireEvent.keyDown(section, { key: "+" });
    expect(map.getAttribute("viewBox")).not.toBe(whole);
    fireEvent.keyDown(section, { key: "0" });
    expect(map.getAttribute("viewBox")).toBe(whole);
  });

  it("un clic sin arrastrar sigue abriendo el planeta", async () => {
    const user = userEvent.setup();
    const { onSelect } = setup();
    await user.click(screen.getByRole("button", { name: /Abrir Redes/ }));
    expect(onSelect).toHaveBeenCalledWith("a");
  });

  it("sin WebGL no ofrece la vista 3D", () => {
    setup();
    expect(screen.queryByRole("button", { name: /3D/ })).toBeNull();
  });
});
