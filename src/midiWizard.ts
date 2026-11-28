// Asistente de mapeo: qué se pide en cada paso y cómo se interpreta lo que
// manda la consola. Sin React, para poder testearlo.

import { MIDI_ACTIONS, guessJogEncoding, type JogEncoding, type MidiActionDef } from "./midi";

const DECK_STEPS = [
  "play", "cue", "sync", "pfl", "jogTouch", "jog", "pitch", "volume", "gain",
  "eqHigh", "eqMid", "eqLow", "filter", "hot1", "hot2", "hot3", "hot4", "hot5", "hot6", "hot7", "hot8",
  "loop", "loopIn", "loopOut", "reloop", "loopHalf", "loopDouble", "loadSide",
];

/** Orden del mapeo paso a paso: deck izquierdo, deck derecho y mezclador. */
export const WIZARD_STEPS: string[] = [
  ...DECK_STEPS.map((s) => `deckA.${s}`),
  ...DECK_STEPS.map((s) => `deckB.${s}`),
  "mixer.crossfader",
  "mixer.master",
  "mixer.cueMix",
];

const SIDE = { A: "izquierdo (A)", B: "derecho (B)" } as const;

/** Lo que se le pide al usuario para una acción. */
export function stepPrompt(action: string): string {
  const def = MIDI_ACTIONS.find((a) => a.id === action);
  if (!def) return action.startsWith("script.") ? "Apretá el botón de la consola para esta acción." : action;
  const m = action.match(/^deck([AB])\.(.+)$/);
  if (!m) {
    if (action === "mixer.crossfader") return "Llevá el crossfader despacio hacia la derecha (deck B).";
    if (def.kind === "absolute") return `Girá ${def.label.toLowerCase()} despacio hacia la derecha (subir).`;
    return `Apretá ${def.label}.`;
  }
  const side = SIDE[m[1] as "A" | "B"];
  const what = m[2];
  switch (what) {
    case "jog":
      return `Girá el jog del deck ${side} despacio hacia adelante (como las agujas del reloj).`;
    case "jogTouch":
      return `Apoyá la mano arriba del jog del deck ${side}.`;
    case "pitch":
      return `Mové el pitch del deck ${side} despacio hacia el + (más rápido).`;
    case "volume":
      return `Subí despacio el fader de volumen del deck ${side}.`;
    default:
      if (def.kind === "absolute") return `Girá ${def.label} del deck ${side} despacio hacia la derecha.`;
      return `Apretá ${def.label} del deck ${side}.`;
  }
}

export const kindOf = (action: string): MidiActionDef["kind"] =>
  MIDI_ACTIONS.find((a) => a.id === action)?.kind ?? "button";

/**
 * Se pidió mover un fader/perilla hacia "más". Si los valores bajaron, el
 * control está al revés. null si no alcanza para saber.
 */
export function inferInvert(values: number[]): boolean | null {
  if (values.length < 2) return null;
  const d = values[values.length - 1] - values[0];
  if (d === 0) return null;
  return d < 0;
}

/** Codificación del jog a partir de los pasos que mandó al girarlo hacia adelante. */
export function inferJog(values: number[]): JogEncoding | null {
  return values.length >= 2 ? guessJogEncoding(values) : null;
}
