// Rango de BPM preferido: el análisis a veces encuentra el doble o la mitad
// del tempo (pasa mucho con salsa, cumbia o reggaetón). El tempo detectado se
// lleva al rango que elige el DJ, en general o por género.
import type { TrackAnalysis } from "./engine/analysis";

export interface BpmRange {
  min: number;
  max: number;
}

export interface BpmRule extends BpmRange {
  /** texto que tiene que aparecer en el género (sin mayúsculas ni acentos) */
  genre: string;
}

export const DEFAULT_BPM_RANGE: BpmRange = { min: 70, max: 180 };

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** ¿Es un rango usable? Entre 40 y 250 BPM, con el máximo por encima del mínimo. */
export function validRange(r: BpmRange): boolean {
  return Number.isFinite(r.min) && Number.isFinite(r.max) && r.min >= 40 && r.max <= 250 && r.max > r.min;
}

/**
 * Reglas por género escritas como "salsa 80-110; dnb 160-180". Devuelve las
 * válidas y los pedazos que no se entendieron.
 */
export function parseBpmRules(text: string): { rules: BpmRule[]; errors: string[] } {
  const rules: BpmRule[] = [];
  const errors: string[] = [];
  for (const part of text.split(/[;\n]+/)) {
    const raw = part.trim();
    if (!raw) continue;
    const m = raw.match(/^(.+?)\s*[:=]?\s*(\d{2,3})\s*[-–a]\s*(\d{2,3})$/i);
    const rule = m ? { genre: plain(m[1]), min: Number(m[2]), max: Number(m[3]) } : null;
    if (rule && rule.genre && validRange(rule)) rules.push(rule);
    else errors.push(raw);
  }
  return { rules, errors };
}

/** Rango para un género: la primera regla que coincide, si no el general. */
export function rangeFor(genre: string | undefined, rules: BpmRule[], fallback: BpmRange): BpmRange {
  const g = plain(genre ?? "");
  if (g) for (const r of rules) if (g.includes(r.genre)) return r;
  return fallback;
}

/**
 * Elige entre el BPM, su doble y su mitad (hasta ×8 / ÷8) el que cae en el
 * rango. Si ninguno entra (rango angosto), el más cercano al rango. Un BPM que
 * ya está en el rango no cambia.
 */
export function foldBpm(bpm: number, range: BpmRange): number {
  if (!(bpm > 0) || !validRange(range)) return bpm;
  // distancia en octavas al rango (0 = adentro)
  const dist = (b: number) =>
    b < range.min ? Math.log2(range.min / b) : b > range.max ? Math.log2(b / range.max) : 0;
  let best = bpm;
  for (const k of [0, -1, 1, -2, 2, -3, 3]) {
    const b = bpm * 2 ** k;
    if (dist(b) < dist(best) - 1e-9) best = b;
  }
  return Math.round(best * 100) / 100;
}

/**
 * Aplica el rango a un análisis. Lo que el DJ corrigió a mano no se toca. El
 * primer beat sigue siendo un beat: al dividir quedan los beats pares, al
 * doblar se agregan los del medio.
 */
export function applyBpmRange(analysis: TrackAnalysis, range: BpmRange): TrackAnalysis {
  if (analysis.edited) return analysis;
  const bpm = foldBpm(analysis.bpm, range);
  return bpm === analysis.bpm ? analysis : { ...analysis, bpm };
}
