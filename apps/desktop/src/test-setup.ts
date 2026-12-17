import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import "./i18n";

afterEach(() => cleanup());

// jsdom no trae matchMedia.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
