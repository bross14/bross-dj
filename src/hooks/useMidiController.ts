import { useCallback, useEffect, useRef, useState } from "react";
import { MidiController, loadMidiMap, saveMidiMap, sanitizeMidiMap, type MidiBinding, type MidiEvent, type MidiMap, type RawMidi } from "../midi";
import { detectPreset, type MidiPreset } from "../midiPresets";

/** Consola reconocida: su preset (si hay) y la clave con la que se guarda su mapa. */
export interface MidiProfile {
  key: string;
  device: string;
  preset: MidiPreset | null;
  /** el mapa en uso es el de fábrica sin cambios */
  factory: boolean;
  /** había un mapa propio y no se pisó: el preset se ofrece en el panel */
  offered: boolean;
}

const PROFILES_KEY = "bross.midi.profiles.v1";

export function loadProfiles(): Record<string, MidiMap> {
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILES_KEY) ?? "{}") as Record<string, unknown>;
    const out: Record<string, MidiMap> = {};
    for (const [k, v] of Object.entries(raw ?? {})) out[k] = sanitizeMidiMap(v);
    return out;
  } catch {
    return {};
  }
}

function saveProfile(key: string, map: MidiMap | null) {
  try {
    const all = loadProfiles();
    if (map) all[key] = map;
    else delete all[key];
    localStorage.setItem(PROFILES_KEY, JSON.stringify(all));
  } catch {
    /* sin almacenamiento */
  }
}

const sameMap = (a: MidiMap, b: MidiMap) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Qué mapa usar con los dispositivos conectados. Pura (se testea sola):
 * - consola con preset y mapa propio guardado → ese mapa
 * - consola con preset sin mapa guardado → el preset, salvo que ya hubiera
 *   un mapa armado a mano (no se pisa: se ofrece)
 * - consola sin preset con mapa guardado (asistente) → ese mapa
 */
export function resolveProfile(
  devices: string[],
  profiles: Record<string, MidiMap>,
  current: MidiMap,
): { profile: MidiProfile | null; map: MidiMap | null } {
  const det = detectPreset(devices);
  if (det) {
    const { device, preset } = det;
    const saved = profiles[preset.id];
    if (saved) return { profile: { key: preset.id, device, preset, factory: sameMap(saved, preset.map), offered: false }, map: saved };
    if (Object.keys(current).length && !sameMap(current, preset.map)) {
      return { profile: { key: preset.id, device, preset, factory: false, offered: true }, map: null };
    }
    return { profile: { key: preset.id, device, preset, factory: true, offered: false }, map: preset.map };
  }
  const device = devices[0];
  if (!device) return { profile: null, map: null };
  const key = `device:${device}`;
  return { profile: { key, device, preset: null, factory: false, offered: false }, map: profiles[key] ?? null };
}

/** Conexión MIDI, mapa de controles, modo aprendizaje y consolas reconocidas. */
export function useMidiController(notify?: (message: string) => void) {
  // ── controladores MIDI ──────────────────────────────────────────────
  const midiRef = useRef<MidiController | null>(null);
  if (!midiRef.current) midiRef.current = new MidiController(loadMidiMap());
  const [midiOk, setMidiOk] = useState(false);
  const [midiDevices, setMidiDevices] = useState<string[]>([]);
  const [midiMap, setMidiMap] = useState<MidiMap>(() => midiRef.current!.getMap());
  const [midiLearning, setMidiLearning] = useState<string | null>(null);
  const [midiProfile, setMidiProfile] = useState<MidiProfile | null>(null);
  const profileRef = useRef<MidiProfile | null>(null);
  profileRef.current = midiProfile;
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const midiActions = useRef<(e: MidiEvent) => void>(() => undefined);
  const jogState = useRef({
    A: { touch: false, acc: 0, bendTimer: 0 },
    B: { touch: false, acc: 0, bendTimer: 0 },
  });

  /** Aplica un mapa y lo guarda (global y en el perfil de la consola). */
  const commit = useCallback((map: MidiMap, opts: { profile?: boolean } = {}) => {
    midiRef.current!.setMap(map);
    setMidiMap(map);
    saveMidiMap(map);
    const p = profileRef.current;
    if (p && opts.profile !== false) {
      saveProfile(p.key, map);
      const factory = !!p.preset && sameMap(map, p.preset.map);
      if (factory !== p.factory || p.offered) setMidiProfile({ ...p, factory, offered: false });
    }
  }, []);

  useEffect(() => {
    const midi = midiRef.current!;
    midi.onEvent = (e) => midiActions.current(e);
    midi.onMapChanged = () => commit(midi.getMap());
    let lastKey: string | null = null;
    midi.onDevices = (names) => {
      setMidiDevices(names);
      const { profile, map } = resolveProfile(names, loadProfiles(), midi.getMap());
      // desenchufar no borra nada: el mapa queda para la próxima vez
      if (!profile) return;
      setMidiProfile(profile);
      profileRef.current = profile;
      if (profile.key === lastKey) return;
      lastKey = profile.key;
      if (map) {
        midi.setMap(map);
        setMidiMap(map);
        saveMidiMap(map);
        saveProfile(profile.key, map);
      }
      if (profile.preset) {
        notifyRef.current?.(
          profile.offered
            ? `Detectada ${profile.preset.name}: tenés tu propio mapeo. El de fábrica está en Ajustes → MIDI.`
            : `Detectada ${profile.preset.name}: mapeo cargado.`,
        );
      }
    };
    void midi.start().then(setMidiOk);
  }, [commit]);

  const midiLearn = useCallback(
    (action: string | null, done?: (action: string, b: MidiBinding) => void) => {
      setMidiLearning(action);
      midiRef.current!.learn(action, (a, b) => {
        commit(midiRef.current!.getMap());
        setMidiLearning(null);
        done?.(a, b);
      });
    },
    [commit],
  );

  const midiClear = useCallback(
    (action: string) => {
      const map = midiRef.current!.getMap();
      delete map[action];
      commit(map);
    },
    [commit],
  );

  /** cambia datos de una asignación (codificación del jog, invertir…) */
  const midiPatch = useCallback(
    (action: string, patch: Partial<MidiBinding>) => {
      const map = midiRef.current!.getMap();
      if (!map[action]) return;
      const next: MidiBinding = { ...map[action], ...patch };
      for (const k of Object.keys(patch) as (keyof MidiBinding)[]) if (patch[k] === undefined) delete next[k];
      map[action] = next;
      commit(map);
    },
    [commit],
  );

  /** reemplaza el mapa entero (addons) */
  const midiLoadMap = useCallback((map: MidiMap) => commit(map), [commit]);

  const midiClearAll = useCallback(() => commit({}), [commit]);

  /** vuelve al mapeo de fábrica de la consola conectada */
  const midiUsePreset = useCallback(() => {
    const p = profileRef.current;
    if (p?.preset) commit(p.preset.map);
  }, [commit]);

  /** el asistente ve lo que llega; devolver true evita que el control actúe */
  const midiMonitor = useCallback((fn: ((m: RawMidi) => boolean | void) | null) => {
    midiRef.current!.monitor = fn;
  }, []);

  return {
    midiRef,
    midiOk,
    midiDevices,
    midiMap,
    midiLearning,
    midiActions,
    jogState,
    midiProfile,
    midiLearn,
    midiClear,
    midiClearAll,
    midiLoadMap,
    midiPatch,
    midiUsePreset,
    midiMonitor,
  };
}
