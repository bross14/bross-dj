// Asistente de mapeo: qué se pide en cada paso y cómo se interpreta lo que
// manda la consola. Sin React, para poder testearlo.

import { MIDI_ACTIONS, guessJogEncoding, type JogEncoding, type MidiActionDef } from "./midi";

const DECK_STEPS = [
  "play", "cue", "sync", "pfl", "jogTouch", "jog", "pitch", "volume", "gain",
  "eqHigh", "eqMid", "eqLow", "filter", "pad1", "pad2", "pad3", "pad4", "pad5", "pad6", "pad7", "pad8",
  "pageCue", "pageRoll", "pageLoop", "pageSampler",
  "loop", "loopIn", "loopOut", "reloop", "loopHalf", "loopDouble", "loadSide",
];

/** Orden del mapeo paso a paso: deck izquierdo, deck derecho y mezclador. */
export const WIZARD_STEPS: string[] = [
  ...DECK_STEPS.map((s) => `deckA.${s}`),
  ...DECK_STEPS.map((s) => `deckB.${s}`),
  "mixer.crossfader",
  "mixer.master",
  "mixer.cueMix",
  "mixer.cueLevel",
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
    case "pad1": case "pad2": case "pad3": case "pad4": case "pad5": case "pad6": case "pad7": case "pad8":
      return `Apretá el pad ${what.slice(3)} del deck ${side} (con la consola en modo HOT CUE).`;
    case "pageCue": case "pageRoll": case "pageLoop": case "pageSampler":
      return `Apretá el botón de modo de pads ${def.label.split(": ")[1]} del deck ${side} (si no lo tiene, Saltar).`;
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
