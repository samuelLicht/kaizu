import { formatBytes, splitCitations } from "./ai";

describe("splitCitations", () => {
  it("separa las citas válidas y deja el resto como texto", () => {
    expect(splitCitations("TCP usa tres pasos [1] y UDP no [2].", 2)).toEqual([
      { kind: "text", text: "TCP usa tres pasos " },
      { kind: "cite", n: 1 },
      { kind: "text", text: " y UDP no " },
      { kind: "cite", n: 2 },
      { kind: "text", text: "." },
    ]);
  });

  it("deja como texto los números que no son fuentes", () => {
    expect(splitCitations("Ver [4] y [0]", 3)).toEqual([{ kind: "text", text: "Ver [4] y [0]" }]);
  });

  it("mientras la respuesta llega, todo es texto", () => {
    expect(splitCitations("Hola [1]", 0)).toEqual([{ kind: "text", text: "Hola [1]" }]);
  });
});

describe("formatBytes", () => {
  it("usa GB con una cifra decimal y MB para lo pequeño", () => {
    expect(formatBytes(5_680_522_464)).toBe("5,7 GB");
    expect(formatBytes(639_150_592)).toBe("639 MB");
  });
});
