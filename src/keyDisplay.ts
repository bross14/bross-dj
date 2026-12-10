// Cómo se muestra la tonalidad: Camelot (8A), musical (Am) o las dos.
// El análisis guarda el nombre con sostenidos ("A# min"); para leerlo como
// músico se usa la escritura habitual de cada tonalidad (Bbm, Eb, F#).

export type KeyDisplay = "camelot" | "musical" | "both";

// escritura habitual: la que tiene menos alteraciones en la armadura
const MAJOR = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const MINOR = ["Cm", "C#m", "Dm", "Ebm", "Em", "Fm", "F#m", "Gm", "G#m", "Am", "Bbm", "Bm"];
const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS: Record<string, string> = { Db: "C#", Eb: "D#", Gb: "F#", Ab: "G#", Bb: "A#", Cb: "B", Fb: "E" };

/**
 * "A# min" → "Bbm", "C# maj" → "Db", "Am" → "Am". También entiende tags de
 * archivos ("F#m", "Bb", "Ebmin"). Devuelve null si no lo reconoce.
 */
export function musicalKey(name: string | null | undefined): string | null {
  const m = (name ?? "").trim().match(/^([A-Ga-g])([#b♯♭]?)\s*(maj(or)?|min(or)?|m)?$/);
  if (!m) return null;
  let note = m[1].toUpperCase() + (m[2] === "♯" ? "#" : m[2] === "♭" ? "b" : m[2]);
  if (FLATS[note]) note = FLATS[note];
  const i = SHARPS.indexOf(note);
  if (i < 0) return null;
  const minor = !!m[3] && m[3].toLowerCase().startsWith("m") && !m[3].toLowerCase().startsWith("maj");
  return minor ? MINOR[i] : MAJOR[i];
}

/** Texto de la tonalidad según la preferencia; cae en lo que haya. */
export function formatKey(camelot: string | null | undefined, keyName: string | null | undefined, mode: KeyDisplay): string {
  const musical = musicalKey(keyName);
  const cam = camelot || "";
  if (mode === "camelot") return cam || musical || "";
  if (mode === "musical") return musical || cam;
  if (cam && musical) return `${cam} · ${musical}`;
  return cam || musical || "";
}
