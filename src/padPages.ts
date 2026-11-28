// Páginas de los pads (HOT CUE, ROLL, LOOPS…): qué hace cada pad en cada
// página. Lo usan los pads de la pantalla y los de la consola MIDI, así los
// dos hacen siempre lo mismo.

import type { DeckRuntime, SampleSlot } from "./engine/audio";
import { STEM_PRESETS, type StemGains } from "./engine/stems";
import type { UserPad } from "./userActions";

export type PadPage = "cue" | "loop" | "roll" | "slicer" | "sampler" | "stems" | "user";

export const PAD_PAGES: { id: PadPage; label: string; sub: string; color: string }[] = [
  { id: "cue", label: "HOT CUE", sub: "8 puntos de cue", color: "#d9a92f" },
  { id: "roll", label: "ROLL", sub: "repetir mientras se aprieta", color: "#2fa851" },
  { id: "loop", label: "LOOPS", sub: "de 1/4 a 32 beats", color: "#2d7fd6" },
  { id: "slicer", label: "SLICER", sub: "saltar a un beat de la frase", color: "#8b5cf6" },
  { id: "sampler", label: "SAMPLER", sub: "8 sonidos", color: "#c2473c" },
  { id: "stems", label: "STEMS", sub: "voz, bajo, percusión, instr.", color: "#d9a92f" },
  { id: "user", label: "USER", sub: "tus scripts", color: "#6b7280" },
];

export const ROLL_BEATS = [0.25, 0.5, 0.75, 1, 2, 4, 8, 16];
/** largo de cada pad de la página LOOPS */
export const LOOP_BEATS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];

export const STEM_KEYS: { key: keyof StemGains; label: string; color: string }[] = [
  { key: "vocal", label: "VOZ", color: "#f5c542" },
  { key: "bass", label: "BAJO", color: "#ef4b4b" },
  { key: "perc", label: "PERC", color: "#22cfd6" },
  { key: "instr", label: "INSTR", color: "#27c45f" },
];

/** Página siguiente o anterior (da la vuelta). */
export function stepPadPage(page: PadPage, dir: 1 | -1): PadPage {
  const i = Math.max(0, PAD_PAGES.findIndex((p) => p.id === page));
  return PAD_PAGES[(i + dir + PAD_PAGES.length) % PAD_PAGES.length].id;
}

/** Lo que un pad necesita para actuar sobre su deck. */
export interface PadHandlers {
  runtime: Pick<DeckRuntime, "bpm" | "playing">;
  stems?: StemGains;
  hotCue: (slot: number) => void;
  hotCueClear: (slot: number) => void;
  loopPad: (beats: number) => void;
  rollStart: (beats: number) => void;
  rollEnd: () => void;
  slice: (slot: number) => void;
  samplePlay: (slot: number) => void;
  sampleClear: (slot: number) => void;
  userPad: (slot: number) => void;
  setStems: (g: StemGains) => void;
}

/**
 * Pad `i` (0..7) apretado en la página `page`. Con SHIFT borra (hot cue o
 * sample), como Mayús+clic en la pantalla.
 */
export function padPress(page: PadPage, i: number, h: PadHandlers, shift = false): void {
  switch (page) {
    case "cue":
      return shift ? h.hotCueClear(i) : h.hotCue(i);
    case "loop":
      if (h.runtime.bpm) h.loopPad(LOOP_BEATS[i]);
      return;
    case "roll":
      if (h.runtime.bpm && h.runtime.playing) h.rollStart(ROLL_BEATS[i]);
      return;
    case "slicer":
      if (h.runtime.bpm) h.slice(i);
      return;
    case "sampler":
      return shift ? h.sampleClear(i) : h.samplePlay(i);
    case "user":
      return h.userPad(i);
    case "stems": {
      if (!h.stems) return;
      // pads 1-4: sacar/poner cada stem; 5-8: los presets (acapella, instrumental…)
      const s = STEM_KEYS[i];
      if (s) {
        const v = h.stems[s.key];
        h.setStems({ ...h.stems, [s.key]: v > 0.01 ? 0 : 1 });
      } else {
        const pr = STEM_PRESETS[i - STEM_KEYS.length];
        if (pr) h.setStems({ ...pr.gains });
      }
    }
  }
}

/** Pad soltado: solo importa en ROLL (el roll dura mientras se aprieta). */
export function padRelease(page: PadPage, _i: number, h: PadHandlers): void {
  if (page === "roll") h.rollEnd();
}

export interface PadLightInput {
  runtime: Pick<DeckRuntime, "cues" | "loopStart" | "loopBeats" | "rolling" | "rollBeats" | "bpm">;
  samples?: (SampleSlot | null)[];
  stems?: StemGains;
  userPads?: UserPad[];
}

/** Si la luz del pad `i` va encendida en la página `page`. */
export function padLit(page: PadPage, i: number, s: PadLightInput): boolean {
  const r = s.runtime;
  switch (page) {
    case "cue":
      return r.cues[i] != null;
    case "loop":
      return r.loopStart != null && r.loopBeats != null && Math.abs(r.loopBeats - LOOP_BEATS[i]) < 1e-3;
    case "roll":
      return !!r.rolling && r.rollBeats === ROLL_BEATS[i];
    case "slicer":
      return !!r.bpm;
    case "sampler":
      return !!s.samples?.[i];
    case "user":
      return !!s.userPads?.[i];
    case "stems": {
      const k = STEM_KEYS[i];
      if (k) return (s.stems?.[k.key] ?? 1) > 0.01;
      const pr = STEM_PRESETS[i - STEM_KEYS.length];
      return !!pr && !!s.stems && STEM_KEYS.every((x) => Math.abs((s.stems![x.key] ?? 1) - pr.gains[x.key]) < 0.01);
    }
  }
}
