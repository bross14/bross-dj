// Secciones de la canción (intro, cuerpo, break, outro) a partir de la onda
// detallada: se mide la energía de cada frase de 16 beats y se compara con
// la del tema. Es una estimación para orientarse, no una verdad.

import type { WaveDetail } from "./engine/waveform";

export type SectionKind = "intro" | "body" | "break" | "outro";

export interface Section {
  start: number;
  end: number;
  kind: SectionKind;
}

export const SECTION_NAMES: Record<SectionKind, string> = {
  intro: "Intro",
  body: "Cuerpo",
  break: "Break",
  outro: "Outro",
};

/** Percentil `p` (0..1) de una lista. */
function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
}

/**
 * Divide el tema en frases (16 beats con rejilla, si no 8 s) y las etiqueta:
 * - intro / outro: las frases flojas del principio y del final
 * - break: frases del medio sin graves o con poca energía
 * - cuerpo: el resto
 * Frases vecinas con la misma etiqueta se juntan.
 */
export function songSections(
  detail: WaveDetail | null,
  duration: number,
  grid: { bpm: number; firstBeat: number } | null,
): Section[] {
  if (!detail || detail.low.length === 0 || !(duration > 30)) return [];
  const n = detail.low.length;
  const phrase = grid && grid.bpm > 0 ? (16 * 60) / grid.bpm : 8;
  // límites de frase alineados a la rejilla
  const edges: number[] = [0];
  let t = grid ? grid.firstBeat - Math.floor(grid.firstBeat / phrase) * phrase : 0;
  if (t <= 0.5) t += phrase;
  for (; t < duration - phrase * 0.25; t += phrase) edges.push(t);
  edges.push(duration);
  if (edges.length < 5) return [];

  const energy: number[] = [];
  const bass: number[] = [];
  for (let k = 0; k + 1 < edges.length; k++) {
    const a = Math.floor(edges[k] * detail.rate);
    const b = Math.min(n, Math.max(a + 1, Math.floor(edges[k + 1] * detail.rate)));
    let e = 0;
    let l = 0;
    for (let i = a; i < b; i++) {
      e += Math.max(detail.low[i], detail.mid[i], detail.high[i]);
      l += detail.low[i];
    }
    energy.push(e / (b - a));
    bass.push(l / (b - a));
  }

  // escala propia del tema: 0 = la frase más floja, 1 = la típica fuerte
  // (percentil 75). Así no depende del volumen ni de la compresión de la onda.
  const span = (vals: number[]) => {
    const lo = Math.min(...vals);
    const hi = percentile(vals, 0.75);
    return { lo, hi, at: (v: number) => (hi > lo ? (v - lo) / (hi - lo) : 1) };
  };
  const E = span(energy);
  const L = span(bass);
  // sin contraste entre frases no hay secciones que marcar
  if (!(E.hi > 0) || (E.hi < E.lo * 1.12 && L.hi < L.lo * 1.12)) {
    return [{ start: 0, end: duration, kind: "body" }];
  }
  const strong = (k: number) => E.at(energy[k]) >= 0.6 && L.at(bass[k]) >= 0.6;
  const weak = (k: number) => E.at(energy[k]) < 0.35 || L.at(bass[k]) < 0.45;

  const count = energy.length;
  const maxEdge = Math.floor(count * 0.4);
  let introEnd = 0;
  while (introEnd < maxEdge && !strong(introEnd)) introEnd++;
  let outroStart = count;
  while (outroStart > count - maxEdge && outroStart - 1 > introEnd && !strong(outroStart - 1)) outroStart--;

  const kinds: SectionKind[] = energy.map((_, k) =>
    k < introEnd ? "intro" : k >= outroStart ? "outro" : weak(k) ? "break" : "body",
  );

  const out: Section[] = [];
  kinds.forEach((kind, k) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.end = edges[k + 1];
    else out.push({ start: edges[k], end: edges[k + 1], kind });
  });
  return out;
}

// las ondas piden las secciones en cada cuadro: se calculan una vez por onda
const cache = new WeakMap<WaveDetail, { key: string; sections: Section[] }>();

/** Igual que songSections, recordando el resultado por onda y rejilla. */
export function sectionsFor(
  detail: WaveDetail | null,
  duration: number,
  grid: { bpm: number; firstBeat: number } | null,
): Section[] {
  if (!detail) return [];
  const key = `${duration.toFixed(2)}|${grid?.bpm ?? 0}|${grid?.firstBeat ?? 0}`;
  const hit = cache.get(detail);
  if (hit && hit.key === key) return hit.sections;
  const sections = songSections(detail, duration, grid);
  cache.set(detail, { key, sections });
  return sections;
}

/** Colores de cada sección (franja sobre la onda). */
export const SECTION_COLORS: Record<SectionKind, string> = {
  intro: "rgba(140,200,255,.55)",
  body: "rgba(255,255,255,.14)",
  break: "rgba(255,190,80,.65)",
  outro: "rgba(200,140,255,.55)",
};

/** "Intro 0:00–0:31 · Break 2:10–2:42 · …" para el tooltip. */
export function sectionsSummary(sections: Section[]): string {
  const f = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return sections
    .filter((s) => s.kind !== "body")
    .map((s) => `${SECTION_NAMES[s.kind]} ${f(s.start)}–${f(s.end)}`)
    .join(" · ");
}
