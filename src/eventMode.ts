// Modo evento: vigilar que el audio no se corte mientras se pasa música en
// vivo. Lógica pura (sin React ni Web Audio) para poder probarla.
import type { PlaybackCounters } from "./engine/audio";

export type AudioOutput = "master" | "cue";

/** Un corte de audio detectado en una salida. */
export interface AudioGlitch {
  /** cuándo se detectó (Date.now) */
  at: number;
  output: AudioOutput;
  /** cuántos cortes hubo desde la lectura anterior */
  events: number;
  /** silencio total de esos cortes, en milisegundos */
  ms: number;
}

/**
 * Compara dos lecturas de los contadores de una salida y devuelve el corte
 * nuevo, si lo hay. Si los contadores bajaron (la salida se reabrió) no se
 * informa nada: es otra salida, no un corte.
 */
export function detectGlitch(
  prev: PlaybackCounters | null,
  next: PlaybackCounters | null,
  output: AudioOutput,
  at: number,
): AudioGlitch | null {
  if (!prev || !next) return null;
  const events = next.underrunEvents - prev.underrunEvents;
  if (events <= 0) return null;
  const ms = Math.max(0, Math.round((next.underrunDuration - prev.underrunDuration) * 1000));
  return { at, output, events, ms };
}

/** Texto corto para el aviso en pantalla. */
export function glitchMessage(g: AudioGlitch): string {
  const where = g.output === "master" ? "master" : "auriculares";
  const times = g.events === 1 ? "un corte" : `${g.events} cortes`;
  return `Modo evento: ${times} de audio en ${where} (${g.ms} ms). Cerrá otros programas o subí el búfer de la placa.`;
}

/** Cortes del master que cayeron durante una grabación, en segundos desde su inicio. */
export function glitchesForRecording(glitches: AudioGlitch[], startedAt: number, stoppedAt: number) {
  return glitches
    .filter((g) => g.output === "master" && g.at >= startedAt && g.at <= stoppedAt)
    .map((g) => ({ sec: (g.at - startedAt) / 1000, ms: g.ms, events: g.events }));
}
