// Secciones de la canción sobre la onda.
import { describe, expect, it } from "vitest";
import { sectionsFor, sectionsSummary, songSections } from "../src/sections";
import type { WaveDetail } from "../src/engine/waveform";

const RATE = 20;

/** Tema sintético: `low(t)` y `top(t)` (medios y agudos) por segundo. */
function wave(seconds: number, low: (t: number) => number, top: (t: number) => number): WaveDetail {
  const n = seconds * RATE;
  const f = (g: (t: number) => number) => Float32Array.from({ length: n }, (_, i) => g(i / RATE));
  return { rate: RATE, low: f(low), mid: f(top), high: f(top) };
}

// 128 BPM: una frase de 16 beats dura 7,5 s. Estructura:
// 0–30 intro sin bajo · 30–120 cuerpo · 120–150 break sin bajo · 150–240 cuerpo · 240–270 outro
const grid = { bpm: 128, firstBeat: 0 };
const track = wave(
  270,
  (t) => (t < 30 || (t >= 120 && t < 150) || t >= 240 ? 0.05 : 0.9),
  (t) => (t < 30 || t >= 240 ? 0.35 : t >= 120 && t < 150 ? 0.45 : 0.8),
);

describe("secciones", () => {
  it("encuentra intro, breaks y outro en las frases correctas", () => {
    const s = songSections(track, 270, grid);
    expect(s.map((x) => x.kind)).toEqual(["intro", "body", "break", "body", "outro"]);
    expect(s[0].start).toBe(0);
    expect(s[0].end).toBeCloseTo(30, 5);
    expect(s[2].start).toBeCloseTo(120, 5);
    expect(s[2].end).toBeCloseTo(150, 5);
    expect(s[4].start).toBeCloseTo(240, 5);
    expect(s[4].end).toBe(270);
  });

  it("funciona con poco contraste (onda comprimida, solo falta el bombo)", () => {
    // niveles medidos en la app: sin bombo 0,169 / 0,138, con bombo 0,244 / 0,223
    const off = (t: number) => t < 15.5 || (t >= 58 && t < 73) || t >= 104;
    const soft = wave(120, (t) => (off(t) ? 0.138 : 0.223), (t) => (off(t) ? 0.169 : 0.244));
    const s = songSections(soft, 120, { bpm: 124, firstBeat: 0.471 });
    expect(s.map((x) => x.kind)).toEqual(["intro", "body", "break", "body", "outro"]);
    const brk = s[2];
    // el break cae en frases de 16 beats que se pisan con 58–73 s
    expect(brk.start).toBeGreaterThan(50);
    expect(brk.end).toBeLessThan(80);
  });

  it("un tema parejo es todo cuerpo", () => {
    const flat = wave(200, () => 0.8, () => 0.8);
    expect(songSections(flat, 200, grid).map((x) => x.kind)).toEqual(["body"]);
  });

  it("sin onda o con un tema muy corto no inventa nada", () => {
    expect(songSections(null, 200, grid)).toEqual([]);
    expect(songSections(wave(20, () => 1, () => 1), 20, grid)).toEqual([]);
  });

  it("recuerda el cálculo por onda y lo rehace si cambia la rejilla", () => {
    const a = sectionsFor(track, 270, grid);
    expect(sectionsFor(track, 270, grid)).toBe(a);
    expect(sectionsFor(track, 270, { bpm: 64, firstBeat: 0 })).not.toBe(a);
  });

  it("resume las secciones para el tooltip", () => {
    expect(sectionsSummary(songSections(track, 270, grid))).toBe("Intro 0:00–0:30 · Break 2:00–2:30 · Outro 4:00–4:30");
  });
});
