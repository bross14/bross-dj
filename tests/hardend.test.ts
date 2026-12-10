// Automix: temas que terminan de golpe (sin fundido) se dejan terminar.
import { describe, expect, it } from "vitest";
import { hasHardEnd } from "../src/automix";
import type { WaveDetail } from "../src/engine/waveform";

const RATE = 50;

/** Onda de `seconds` con el nivel que da `level(t)` en las tres bandas. */
function wave(seconds: number, level: (t: number) => number): WaveDetail {
  const n = seconds * RATE;
  const mk = () => Float32Array.from({ length: n }, (_, i) => level(i / RATE));
  return { rate: RATE, low: mk(), mid: mk(), high: mk() };
}

describe("final abrupto", () => {
  it("un tema que termina fuerte es final abrupto", () => {
    const w = wave(120, () => 0.8);
    expect(hasHardEnd(w, { start: 0, end: 120 })).toBe(true);
  });

  it("un tema con fundido de salida no lo es", () => {
    // los últimos 10 s bajan de 0.8 a casi nada
    const w = wave(120, (t) => (t < 110 ? 0.8 : 0.8 * Math.max(0.02, (120 - t) / 10) ** 2));
    expect(hasHardEnd(w, { start: 0, end: 120 })).toBe(false);
  });

  it("se mide hasta el final audible, no hasta el silencio del archivo", () => {
    const w = wave(130, (t) => (t < 120 ? 0.8 : 0));
    expect(hasHardEnd(w, { start: 0, end: 120 })).toBe(true);
  });

  it("sin onda o con un tema muy corto no se arriesga", () => {
    expect(hasHardEnd(null, { start: 0, end: 200 })).toBe(false);
    expect(hasHardEnd(wave(15, () => 0.8), { start: 0, end: 15 })).toBe(false);
  });
});
