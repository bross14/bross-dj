// Rango de BPM preferido (salsa a la mitad, drum and bass al doble, etc.).
import { describe, expect, it } from "vitest";
import { applyBpmRange, foldBpm, parseBpmRules, rangeFor, validRange } from "../src/bpmRange";
import type { TrackAnalysis } from "../src/engine/analysis";

const base: TrackAnalysis = { bpm: 190, bpmConfidence: 1, firstBeat: 0.1, keyName: "Am", camelot: "8A", keyConfidence: 1 };

describe("rango de BPM", () => {
  it("elige la mitad o el doble que cae en el rango", () => {
    // salsa detectada al doble
    expect(foldBpm(190, { min: 80, max: 110 })).toBe(95);
    // drum and bass detectado a la mitad
    expect(foldBpm(87, { min: 160, max: 180 })).toBe(174);
    // ya está en el rango: no cambia
    expect(foldBpm(124, { min: 70, max: 180 })).toBe(124);
  });

  it("si ninguno entra, se queda con el más cercano", () => {
    // 130 no entra en 80-110 y 65 queda más lejos: sigue 130
    expect(foldBpm(130, { min: 80, max: 110 })).toBe(130);
    // 230 → 115 queda más cerca de 80-110
    expect(foldBpm(230, { min: 80, max: 110 })).toBe(115);
  });

  it("no toca nada con un rango inválido", () => {
    expect(validRange({ min: 150, max: 100 })).toBe(false);
    expect(validRange({ min: 20, max: 100 })).toBe(false);
    expect(foldBpm(190, { min: 150, max: 100 })).toBe(190);
  });

  it("entiende reglas por género y avisa lo que no entiende", () => {
    const { rules, errors } = parseBpmRules("Salsa 80-110; dnb: 160-180 ;; cualquier cosa; tango 90-60");
    expect(rules).toEqual([
      { genre: "salsa", min: 80, max: 110 },
      { genre: "dnb", min: 160, max: 180 },
    ]);
    expect(errors).toEqual(["cualquier cosa", "tango 90-60"]);
  });

  it("elige la regla del género, sin acentos ni mayúsculas", () => {
    const { rules } = parseBpmRules("salsa 80-110; regueton 85-100");
    const fb = { min: 70, max: 180 };
    expect(rangeFor("Salsa Romántica", rules, fb)).toEqual({ genre: "salsa", min: 80, max: 110 });
    expect(rangeFor("Reguetón", rules, fb)).toEqual({ genre: "regueton", min: 85, max: 100 });
    expect(rangeFor("House", rules, fb)).toBe(fb);
    expect(rangeFor(undefined, rules, fb)).toBe(fb);
  });

  it("respeta lo que el DJ corrigió a mano", () => {
    const r = { min: 80, max: 110 };
    expect(applyBpmRange(base, r).bpm).toBe(95);
    expect(applyBpmRange(base, r).firstBeat).toBe(0.1);
    const edited = { ...base, edited: true };
    expect(applyBpmRange(edited, r)).toBe(edited);
    const ok = { ...base, bpm: 100 };
    expect(applyBpmRange(ok, r)).toBe(ok);
  });
});
