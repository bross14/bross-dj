import { useEffect, useRef, useState } from "react";
import type { AudioEngine, PlaybackCounters } from "../engine/audio";
import { detectGlitch, glitchMessage, type AudioGlitch } from "../eventMode";

interface Args {
  engine: AudioEngine;
  notify: (msg: string) => void;
  /** modo evento encendido (Ajustes → Audio o el botón EVENTO) */
  enabled: boolean;
}

/** Chromium actualiza playbackStats como mucho una vez por segundo. */
const POLL_MS = 1000;
/** cortes que se guardan (para la hoja .cue de la grabación) */
const MAX_GLITCHES = 500;

/**
 * Vigila los cortes de la salida de audio. Siempre se registran (la
 * grabación los marca en su hoja .cue); con el modo evento encendido además
 * se avisan en pantalla, la PC no se suspende y cerrar la app pide confirmar.
 */
export function useEventMode({ engine, notify, enabled }: Args) {
  const [glitches, setGlitches] = useState<AudioGlitch[]>([]);
  const glitchesRef = useRef<AudioGlitch[]>([]);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    let prev = engine.playbackCounters();
    setSupported(!!prev.master);
    const id = window.setInterval(() => {
      const next = engine.playbackCounters();
      const now = Date.now();
      const found = (["master", "cue"] as const)
        .map((o) => detectGlitch(prev[o] as PlaybackCounters | null, next[o], o, now))
        .filter((g): g is AudioGlitch => !!g);
      prev = next;
      if (!found.length) return;
      glitchesRef.current = [...glitchesRef.current, ...found].slice(-MAX_GLITCHES);
      setGlitches(glitchesRef.current);
      if (enabledRef.current) notify(glitchMessage(found[0]));
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [engine, notify]);

  // el proceso principal evita la suspensión y pide confirmar antes de cerrar
  useEffect(() => {
    window.bross?.setEventMode?.(enabled);
  }, [enabled]);

  // al encenderlo se cuenta desde cero
  const [since, setSince] = useState(() => Date.now());
  useEffect(() => {
    if (enabled) setSince(Date.now());
  }, [enabled]);
  const recent = glitches.filter((g) => g.at >= since);

  return {
    /** todos los cortes registrados en esta sesión */
    glitches,
    /** se lee sin esperar un render (para cortar la grabación) */
    glitchesRef,
    /** cortes desde que se encendió el modo evento */
    eventGlitches: recent.reduce((n, g) => n + g.events, 0),
    /** false si este equipo no informa los cortes */
    supported,
  };
}
