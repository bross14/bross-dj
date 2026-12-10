// Tonalidad en Camelot, musical o las dos, y duración total de la sidelist.
import { describe, expect, it } from "vitest";
import { formatKey, musicalKey } from "../src/keyDisplay";
import { fmtLong } from "../src/components/Browser";

describe("tonalidad", () => {
  it("escribe cada tonalidad como la escribe un músico", () => {
    expect(musicalKey("A# min")).toBe("Bbm");
    expect(musicalKey("C# maj")).toBe("Db");
    expect(musicalKey("F# maj")).toBe("F#");
    expect(musicalKey("G# min")).toBe("G#m");
    expect(musicalKey("A min")).toBe("Am");
    expect(musicalKey("D# min")).toBe("Ebm");
  });

  it("entiende tags de archivos", () => {
    expect(musicalKey("Ebmin")).toBe("Ebm");
    expect(musicalKey("f#m")).toBe("F#m");
    expect(musicalKey("B♭")).toBe("Bb");
    expect(musicalKey("8A")).toBeNull();
    expect(musicalKey("")).toBeNull();
  });

  it("muestra lo pedido y cae en lo que haya", () => {
    expect(formatKey("3A", "A# min", "camelot")).toBe("3A");
    expect(formatKey("3A", "A# min", "musical")).toBe("Bbm");
    expect(formatKey("3A", "A# min", "both")).toBe("3A · Bbm");
    expect(formatKey("3A", "", "musical")).toBe("3A");
    expect(formatKey(null, "A min", "camelot")).toBe("Am");
  });
});

describe("sidelist", () => {
  it("formatea el tiempo total", () => {
    expect(fmtLong(0)).toBe("0:00");
    expect(fmtLong(750)).toBe("12:30");
    expect(fmtLong(3909)).toBe("1:05:09");
  });
});
