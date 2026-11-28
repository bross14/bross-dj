// Mapeos de fábrica para consolas conocidas. Cuando se conecta una, se la
// reconoce por el nombre del puerto MIDI y se carga su mapa sola.
//
// Los números salen de la tabla MIDI de cada consola (las mismas que usan los
// mapeos públicos de Mixxx). No están probados con el equipo en la mano: si
// un control no responde, se corrige con el asistente o con "Aprender".

import { sanitizeMidiMap, type MidiAddress, type MidiBinding, type MidiMap } from "./midi";
import { MIXXX_PRESETS } from "./midiPresetData";

export interface MidiPreset {
  id: string;
  name: string;
  /** se compara con el nombre del puerto (sin mayúsculas ni espacios de más) */
  match: RegExp;
  map: MidiMap;
  /** lo que el preset no cubre o hay que saber */
  notes?: string;
}

const note = (channel: number, number: number, more: Partial<MidiBinding> = {}): MidiBinding => ({ type: "note", channel, number, ...more });
const cc = (channel: number, number: number, more: Partial<MidiBinding> = {}): MidiBinding => ({ type: "cc", channel, number, ...more });
const at = (type: "note" | "cc", channel: number, number: number): MidiAddress => ({ type, channel, number });

type Deck = "A" | "B";
const both = (f: (d: Deck, i: 0 | 1) => MidiMap): MidiMap => ({ ...f("A", 0), ...f("B", 1) });
const hotCues = (d: Deck, channel: number, first: number, count = 8): MidiMap =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`deck${d}.hot${i + 1}`, note(channel, first + i)]));

// ── Pioneer DDJ-400 / DDJ-FLX4 ─────────────────────────────────────────
// Deck 1 en canal 1, deck 2 en canal 2; pads en canales 8 y 10; mixer
// global en canal 7. Faders y perillas de 14 bits (CC n + 32). Jog centrado
// en 64, 720 pasos por vuelta: CC 34 tocado con vinilo, 35 tocado sin
// vinilo, 33 el borde.
const pioneerDdj = (headMix?: number): MidiMap => ({
  ...both((d, ch) => ({
    [`deck${d}.play`]: note(ch, 0x0b),
    [`deck${d}.cue`]: note(ch, 0x0c),
    [`deck${d}.sync`]: note(ch, 0x58),
    [`deck${d}.pfl`]: note(ch, 0x54),
    [`deck${d}.loopIn`]: note(ch, 0x10),
    [`deck${d}.loopOut`]: note(ch, 0x11),
    [`deck${d}.reloop`]: note(ch, 0x4d),
    [`deck${d}.loopHalf`]: note(ch, 0x51),
    [`deck${d}.loopDouble`]: note(ch, 0x53),
    [`deck${d}.loadSide`]: note(6, ch === 0 ? 0x46 : 0x47),
    [`deck${d}.jogTouch`]: note(ch, 0x36),
    [`deck${d}.jog`]: cc(ch, 0x22, { enc: "offset64", res: 720, extra: [at("cc", ch, 0x23), at("cc", ch, 0x21)] }),
    [`deck${d}.pitch`]: cc(ch, 0x00, { lsb: 0x20, inv: true }),
    [`deck${d}.volume`]: cc(ch, 0x13, { lsb: 0x33 }),
    [`deck${d}.gain`]: cc(ch, 0x04, { lsb: 0x24 }),
    [`deck${d}.eqHigh`]: cc(ch, 0x07, { lsb: 0x27 }),
    [`deck${d}.eqMid`]: cc(ch, 0x0b, { lsb: 0x2b }),
    [`deck${d}.eqLow`]: cc(ch, 0x0f, { lsb: 0x2f }),
    [`deck${d}.filter`]: cc(6, ch === 0 ? 0x17 : 0x18, { lsb: ch === 0 ? 0x37 : 0x38 }),
    ...hotCues(d, ch === 0 ? 7 : 9, 0x00),
  })),
  "mixer.crossfader": cc(6, 0x1f, { lsb: 0x3f }),
  ...(headMix != null ? { "mixer.cueMix": cc(6, headMix, { lsb: headMix + 32 }) } : {}),
});

// ── Numark Mixtrack Pro FX / Platinum FX ───────────────────────────────
// Deck 1 en canal 1, deck 2 en canal 2; pads en canales 5 y 6 (modo HOT
// CUE); LOAD y crossfader en el canal 16. Jog en complemento a 2.
const numarkFx = (master: MidiBinding, cueMix: MidiBinding): MidiMap => ({
  ...both((d, ch) => ({
    [`deck${d}.play`]: note(ch, 0x00),
    [`deck${d}.cue`]: note(ch, 0x01),
    [`deck${d}.sync`]: note(ch, 0x02),
    [`deck${d}.pfl`]: note(ch, 0x1b),
    [`deck${d}.loadSide`]: note(15, ch === 0 ? 0x02 : 0x03),
    [`deck${d}.jogTouch`]: note(ch, 0x06),
    [`deck${d}.jog`]: cc(ch, 0x06, { enc: "twos", res: 1024 }),
    [`deck${d}.pitch`]: cc(ch, 0x09, { lsb: 0x29, inv: true }),
    [`deck${d}.volume`]: cc(ch, 0x1c),
    [`deck${d}.gain`]: cc(ch, 0x16),
    [`deck${d}.eqHigh`]: cc(ch, 0x17),
    [`deck${d}.eqMid`]: cc(ch, 0x18),
    [`deck${d}.eqLow`]: cc(ch, 0x19),
    [`deck${d}.filter`]: cc(ch, 0x1a),
    [`deck${d}.loop`]: note(4 + ch, 0x40),
    [`deck${d}.loopHalf`]: note(4 + ch, 0x34),
    [`deck${d}.loopDouble`]: note(4 + ch, 0x35),
    ...hotCues(d, 4 + ch, 0x14),
  })),
  "mixer.crossfader": cc(15, 0x08),
  "mixer.master": master,
  "mixer.cueMix": cueMix,
});

// ── Hercules DJControl Inpulse 200 / 300 ───────────────────────────────
// Botones de deck en canales 2 y 3, pads en 7 y 8, perillas en CC por
// deck; crossfader en el canal 1. Jog: 1 / 127 (complemento a 2), 248 pasos
// por vuelta; CC 10 tocado, CC 9 el borde.
const herculesInpulse = (pads: number, mid: boolean, loops: MidiMap | ((d: Deck, ch: number) => MidiMap)): MidiMap => ({
  ...both((d, i) => {
    const ch = 1 + i;
    return {
      [`deck${d}.play`]: note(ch, 0x07),
      [`deck${d}.cue`]: note(ch, 0x06),
      [`deck${d}.sync`]: note(ch, 0x05),
      [`deck${d}.pfl`]: note(ch, 0x0c),
      [`deck${d}.loadSide`]: note(ch, 0x0d),
      [`deck${d}.jogTouch`]: note(ch, 0x08),
      [`deck${d}.jog`]: cc(ch, 0x0a, { enc: "twos", res: 248, extra: [at("cc", ch, 0x09)] }),
      [`deck${d}.pitch`]: cc(ch, 0x08, { lsb: 0x28 }),
      [`deck${d}.volume`]: cc(ch, 0x00),
      [`deck${d}.gain`]: cc(ch, 0x05),
      [`deck${d}.eqHigh`]: cc(ch, 0x04),
      ...(mid ? { [`deck${d}.eqMid`]: cc(ch, 0x03) } : {}),
      [`deck${d}.eqLow`]: cc(ch, 0x02),
      [`deck${d}.filter`]: cc(ch, 0x01),
      ...(typeof loops === "function" ? loops(d, ch) : loops),
      ...hotCues(d, 6 + i, 0x00, pads),
    };
  }),
  "mixer.crossfader": cc(0, 0x00),
});

const RAW_PRESETS: MidiPreset[] = [
  {
    id: "pioneer-ddj-flx4",
    name: "Pioneer DDJ-FLX4",
    match: /ddj[\s-]?flx4/,
    map: pioneerDdj(0x0c),
    notes: "Pads en modo HOT CUE. El volumen master es analógico (no manda MIDI).",
  },
  {
    id: "pioneer-ddj-400",
    name: "Pioneer DDJ-400",
    match: /ddj[\s-]?400/,
    map: pioneerDdj(),
    notes: "Pads en modo HOT CUE. Master y mezcla de auriculares son analógicos.",
  },
  {
    id: "numark-mixtrack-platinum-fx",
    name: "Numark Mixtrack Platinum FX",
    match: /mixtrack\s*platinum\s*fx/,
    map: numarkFx(cc(14, 0x23), cc(15, 0x0d)),
    notes: "Decks 1 y 2 (los 3 y 4 no se usan). Pads en modo HOT CUE.",
  },
  {
    id: "numark-mixtrack-pro-fx",
    name: "Numark Mixtrack Pro FX",
    match: /mixtrack\s*pro\s*fx/,
    map: numarkFx(cc(14, 0x23), cc(14, 0x27)),
    notes: "Pads en modo HOT CUE.",
  },
  {
    id: "hercules-inpulse-300",
    name: "Hercules DJControl Inpulse 300",
    match: /inpulse\s*300/,
    map: herculesInpulse(8, true, (d, ch) => ({
      [`deck${d}.loopIn`]: note(ch, 0x09),
      [`deck${d}.loopOut`]: note(ch, 0x0a),
    })),
    notes: "Pads en modo HOT CUE. Master y auriculares son analógicos.",
  },
  {
    id: "hercules-inpulse-200",
    name: "Hercules DJControl Inpulse 200",
    match: /inpulse\s*200/,
    map: herculesInpulse(4, false, (d, ch) => ({
      [`deck${d}.loop`]: note(ch, 0x09),
      [`deck${d}.reloop`]: note(ch, 0x0a),
    })),
    notes: "4 hot cues por deck (los pads de la consola). Sin EQ medios.",
  },
];

// pasan por el mismo filtro que un addon: si hay un error de tipeo se nota en los tests.
// Los hechos a mano van primero (gana el primero que reconoce el nombre del puerto).
export const MIDI_PRESETS: MidiPreset[] = [...RAW_PRESETS, ...MIXXX_PRESETS].map((p) => ({ ...p, map: sanitizeMidiMap(p.map) }));

const norm = (s: string) => s.toLowerCase().replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();

/** Preset para un puerto MIDI ("DDJ-FLX4", "DJControl Inpulse 300 MIDI 1"…) o null. */
export function findPreset(deviceName: string): MidiPreset | null {
  const n = norm(deviceName);
  return MIDI_PRESETS.find((p) => p.match.test(n)) ?? null;
}

/** Primer dispositivo conectado que tiene preset. */
export function detectPreset(devices: string[]): { device: string; preset: MidiPreset } | null {
  for (const device of devices) {
    const preset = findPreset(device);
    if (preset) return { device, preset };
  }
  return null;
}
