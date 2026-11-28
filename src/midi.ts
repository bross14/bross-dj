// Controladores MIDI: aprendizaje (MIDI-learn), mapeo de acciones y luces
// de retorno (LED feedback). Funciona con cualquier controlador que mande
// notas o CC estándar; el usuario asigna cada control a una acción.

export type MidiKind = "button" | "absolute" | "relative";

export interface MidiActionDef {
  id: string;
  label: string;
  group: string;
  kind: MidiKind;
  /** tiene luz en el controlador (se enciende según el estado) */
  led?: boolean;
}

/**
 * Cómo manda un control relativo (jog, encoder) cada paso:
 * - "twos": complemento a 2 (1..63 adelante, 127..65 atrás). Numark, Hercules, Reloop.
 * - "offset64": centrado en 64 (65 = +1, 63 = −1). Pioneer DDJ, Denon, Traktor.
 * - "signbit": bit de signo (1..63 adelante, 65..127 atrás = −1..−63). Algunos Behringer.
 * - "absolute": posición 0..127 que da la vuelta; se mide la diferencia.
 */
export type JogEncoding = "twos" | "offset64" | "signbit" | "absolute";

export const JOG_ENCODINGS: { id: JogEncoding; label: string }[] = [
  { id: "twos", label: "Complemento a 2 (1 / 127)" },
  { id: "offset64", label: "Centrado en 64 (65 / 63)" },
  { id: "signbit", label: "Bit de signo (1 / 65)" },
  { id: "absolute", label: "Posición absoluta" },
];

/** Dirección física de un control: nota o CC en un canal. */
export interface MidiAddress {
  /** "note" o "cc" */
  type: "note" | "cc";
  channel: number;
  number: number;
}

export interface MidiBinding extends MidiAddress {
  /** controles relativos: codificación; sin definir se detecta sola */
  enc?: JogEncoding;
  /** controles relativos: pasos por vuelta (128 por defecto) */
  res?: number;
  /** faders/perillas de 14 bits: número del CC con la parte fina (suele ser number + 32) */
  lsb?: number;
  /** faders/perillas: invertir el sentido (p. ej. pitch con el "+" arriba) */
  inv?: boolean;
  /** otras direcciones que hacen lo mismo (p. ej. el jog tocado y el borde del jog) */
  extra?: MidiAddress[];
  /** luces: valores para encendido/apagado (127/0 por defecto) */
  ledOn?: number;
  ledOff?: number;
}

export type MidiMap = Record<string, MidiBinding>;

const DECK_ACTIONS: Omit<MidiActionDef, "id" | "group">[] = [
  { label: "Play / pausa", kind: "button", led: true },
  { label: "CUE", kind: "button", led: true },
  { label: "SYNC", kind: "button", led: true },
  { label: "Key lock", kind: "button", led: true },
  { label: "Modo vinilo", kind: "button", led: true },
  { label: "SLIP", kind: "button", led: true },
  { label: "LOOP (auto)", kind: "button", led: true },
  { label: "LOOP IN", kind: "button" },
  { label: "LOOP OUT", kind: "button" },
  { label: "Loop a la mitad", kind: "button" },
  { label: "Loop al doble", kind: "button" },
  { label: "RELOOP", kind: "button" },
  { label: "Hot cue 1", kind: "button", led: true },
  { label: "Hot cue 2", kind: "button", led: true },
  { label: "Hot cue 3", kind: "button", led: true },
  { label: "Hot cue 4", kind: "button", led: true },
  { label: "Hot cue 5", kind: "button", led: true },
  { label: "Hot cue 6", kind: "button", led: true },
  { label: "Hot cue 7", kind: "button", led: true },
  { label: "Hot cue 8", kind: "button", led: true },
  { label: "ECHO", kind: "button", led: true },
  { label: "REVERSE", kind: "button", led: true },
  { label: "BREAK", kind: "button", led: true },
  { label: "CUE auriculares (PFL)", kind: "button", led: true },
  { label: "Cargar el primero de la sidelist", kind: "button" },
  { label: "Jog: tocar el plato", kind: "button" },
  { label: "Jog: girar", kind: "relative" },
  { label: "Pitch", kind: "absolute" },
  { label: "Volumen (fader)", kind: "absolute" },
  { label: "Gain", kind: "absolute" },
  { label: "EQ agudos", kind: "absolute" },
  { label: "EQ medios", kind: "absolute" },
  { label: "EQ graves", kind: "absolute" },
  { label: "Filtro", kind: "absolute" },
  ...Array.from({ length: 8 }, (_, i) => ({ label: `Pad ${i + 1} (lo que muestre la pantalla)`, kind: "button" as const, led: true })),
  { label: "Página de pads: HOT CUE", kind: "button", led: true },
  { label: "Página de pads: ROLL", kind: "button", led: true },
  { label: "Página de pads: LOOPS", kind: "button", led: true },
  { label: "Página de pads: SLICER", kind: "button", led: true },
  { label: "Página de pads: SAMPLER", kind: "button", led: true },
  { label: "Página de pads: STEMS", kind: "button", led: true },
  { label: "Página de pads: USER", kind: "button", led: true },
  { label: "Página de pads siguiente", kind: "button" },
  { label: "Página de pads anterior", kind: "button" },
];

const DECK_IDS = [
  "play", "cue", "sync", "keylock", "vinyl", "slip", "loop", "loopIn", "loopOut", "loopHalf", "loopDouble",
  "reloop", "hot1", "hot2", "hot3", "hot4", "hot5", "hot6", "hot7", "hot8", "echo", "reverse", "brake",
  "pfl", "loadSide", "jogTouch", "jog", "pitch", "volume", "gain", "eqHigh", "eqMid", "eqLow", "filter",
  "pad1", "pad2", "pad3", "pad4", "pad5", "pad6", "pad7", "pad8",
  "pageCue", "pageRoll", "pageLoop", "pageSlicer", "pageSampler", "pageStems", "pageUser", "pageNext", "pagePrev",
];

export const MIDI_ACTIONS: MidiActionDef[] = [
  ...(["A", "B"] as const).flatMap((d) =>
    DECK_ACTIONS.map((a, i) => ({ ...a, id: `deck${d}.${DECK_IDS[i]}`, group: `Deck ${d}` })),
  ),
  { id: "mixer.crossfader", label: "Crossfader", group: "Mezclador", kind: "absolute" },
  { id: "mixer.master", label: "Volumen master", group: "Mezclador", kind: "absolute" },
  { id: "mixer.cueMix", label: "CUE MIX", group: "Mezclador", kind: "absolute" },
  { id: "mixer.cueLevel", label: "Volumen de auriculares", group: "Mezclador", kind: "absolute" },
  { id: "global.shift", label: "SHIFT (para scripts: shift ? a : b)", group: "Mezclador", kind: "button" },
];

/** Nombre legible de una acción ("Play / pausa · Deck A"). */
export function actionLabel(id: string): string {
  const def = MIDI_ACTIONS.find((a) => a.id === id);
  if (!def) return id.startsWith("script.") ? "Acción con script" : id;
  return def.group === "Mezclador" ? def.label : `${def.label} · ${def.group}`;
}

const isAddr = (b: unknown): b is MidiAddress => {
  const x = b as MidiAddress | null;
  return !!x && (x.type === "note" || x.type === "cc") && Number.isInteger(x.channel) && Number.isInteger(x.number);
};
const cleanAddr = (b: MidiAddress): MidiAddress => ({ type: b.type, channel: b.channel & 15, number: b.number & 127 });
const byte = (v: unknown) => (Number.isInteger(v) ? (v as number) & 127 : undefined);

/** Deja solo datos válidos de un mapa que viene de afuera (addons, archivos). */
export function sanitizeMidiMap(raw: unknown): MidiMap {
  const map: MidiMap = {};
  if (!raw || typeof raw !== "object") return map;
  for (const [k, b] of Object.entries(raw as Record<string, unknown>)) {
    if (!isAddr(b)) continue;
    const src = b as MidiBinding;
    const out: MidiBinding = cleanAddr(src);
    if (JOG_ENCODINGS.some((e) => e.id === src.enc)) out.enc = src.enc;
    if (Number.isFinite(src.res) && (src.res as number) >= 16 && (src.res as number) <= 8192) out.res = src.res;
    if (src.type === "cc" && byte(src.lsb) != null) out.lsb = byte(src.lsb);
    if (src.inv === true) out.inv = true;
    if (Array.isArray(src.extra)) {
      const extra = src.extra.filter(isAddr).map(cleanAddr).slice(0, 8);
      if (extra.length) out.extra = extra;
    }
    if (byte(src.ledOn) != null) out.ledOn = byte(src.ledOn);
    if (byte(src.ledOff) != null) out.ledOff = byte(src.ledOff);
    map[k] = out;
  }
  return map;
}

const MAP_KEY = "bross.midi.v1";

export function loadMidiMap(): MidiMap {
  try {
    const raw = localStorage.getItem(MAP_KEY);
    const v = raw ? (JSON.parse(raw) as MidiMap) : null;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function saveMidiMap(map: MidiMap) {
  try {
    localStorage.setItem(MAP_KEY, JSON.stringify(map));
  } catch {
    /* sin almacenamiento */
  }
}

export function bindingLabel(b: MidiBinding | undefined): string {
  if (!b) return "Sin asignar";
  const base = `${b.type === "note" ? "Nota" : "CC"} ${b.number} · canal ${b.channel + 1}`;
  return b.extra?.length ? `${base} (+${b.extra.length})` : base;
}

/** Evento ya interpretado: botón apretado/soltado, valor 0..1 o giro relativo. */
export type MidiEvent =
  | { action: string; phase: "press" | "release" }
  | { action: string; phase: "value"; value: number }
  | { action: string; phase: "delta"; delta: number };

/** Lo que llega de la consola, sin interpretar (para el asistente). */
export interface RawMidi extends MidiAddress {
  value: number;
  pressed: boolean;
}

/** Decodifica un paso de un control relativo. `last` solo se usa en "absolute". */
export function decodeRelative(value: number, enc: JogEncoding, last?: number): number {
  switch (enc) {
    case "offset64":
      return value - 64;
    case "signbit":
      return value & 64 ? -(value & 63) : value & 63;
    case "absolute":
      return last == null ? 0 : ((value - last + 192) % 128) - 64;
    default:
      return value < 64 ? value : value - 128;
  }
}

/** Un jog que gira despacio manda 1/127 (complemento a 2) o 65/63 (centrado en 64). */
const looksOffset64 = (v: number) => v >= 40 && v <= 88;

/**
 * Adivina la codificación de un jog a partir de valores que mandó al girarlo
 * hacia adelante (sentido horario). Despacio, un jog relativo manda pasos
 * chicos: 1, 2, 3 (complemento a 2) o 65, 66 (centrado en 64). Si los valores
 * avanzan de a uno por todo el rango, es una posición absoluta.
 */
export function guessJogEncoding(values: number[]): JogEncoding {
  if (!values.length) return "twos";
  // pasos chicos hacia adelante: 1..20 o 65..84 → es relativo
  const smallSteps = values.filter((v) => (v >= 1 && v <= 20) || (v >= 65 && v <= 84)).length;
  if (values.length >= 6 && smallSteps < values.length / 2) {
    const distinct = new Set(values).size;
    if (distinct >= values.length * 0.7) {
      let up = 0;
      for (let i = 1; i < values.length; i++) {
        const d = (values[i] - values[i - 1] + 128) % 128;
        if (d > 0 && d < 16) up++;
      }
      if (up >= (values.length - 1) * 0.8) return "absolute";
    }
  }
  const near64 = values.filter(looksOffset64).length;
  return near64 > values.length / 2 ? "offset64" : "twos";
}

const addrKey = (a: MidiAddress) => `${a.type}:${a.channel}:${a.number}`;

/**
 * Conexión con los dispositivos MIDI. Mantiene el mapa acción → control,
 * el modo aprendizaje y las luces de retorno.
 */
export class MidiController {
  private access: MIDIAccess | null = null;
  private map: MidiMap;
  /** índice inverso: "note:0:36" → acción */
  private index = new Map<string, string>();
  /** parte fina de los controles de 14 bits: "cc:0:51" → acción */
  private lsbIndex = new Map<string, string>();
  private msb = new Map<string, number>();
  private learning: string | null = null;
  private onLearned: ((action: string, b: MidiBinding) => void) | null = null;
  /** tras aprender un CC, el siguiente CC+32 en el mismo canal es su parte fina */
  private pendingLsb: { action: string; channel: number; number: number; until: number } | null = null;
  /** codificación detectada sola para los jogs sin `enc` */
  private autoEnc = new Map<string, JogEncoding>();
  private lastAbs = new Map<string, number>();
  private ledState = new Map<string, boolean>();
  devices: string[] = [];
  onEvent: ((e: MidiEvent) => void) | null = null;
  onDevices: ((names: string[]) => void) | null = null;
  /** el mapa cambió solo (se detectó la parte fina de un fader de 14 bits) */
  onMapChanged: (() => void) | null = null;
  /** ve todo lo que llega (asistente); si devuelve true el mensaje no se ejecuta */
  monitor: ((m: RawMidi) => boolean | void) | null = null;

  constructor(map: MidiMap) {
    this.map = { ...map };
    this.reindex();
  }

  async start(): Promise<boolean> {
    if (!navigator.requestMIDIAccess) return false;
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch {
      return false;
    }
    const attach = () => {
      if (!this.access) return;
      this.devices = [];
      this.access.inputs.forEach((input) => {
        input.onmidimessage = (e) => this.onMessage(e);
        this.devices.push(input.name ?? "MIDI");
      });
      // al conectar un controlador sus luces arrancan del estado actual
      this.ledState.clear();
      this.onDevices?.(this.devices);
    };
    attach();
    this.access.onstatechange = attach;
    return true;
  }

  getMap(): MidiMap {
    return { ...this.map };
  }

  setMap(map: MidiMap) {
    this.map = { ...map };
    this.autoEnc.clear();
    this.lastAbs.clear();
    this.msb.clear();
    this.ledState.clear();
    this.reindex();
  }

  /** El próximo control que se mueva queda asignado a `action`. */
  learn(action: string | null, done?: (action: string, b: MidiBinding) => void) {
    // aprender otra cosa cierra la espera de la parte fina del fader anterior
    if (action) this.pendingLsb = null;
    this.learning = action;
    this.onLearned = done ?? null;
  }

  /** Acción asignada a un control físico (o null). */
  actionFor(a: MidiAddress): string | null {
    return this.index.get(addrKey(a)) ?? this.lsbIndex.get(addrKey(a)) ?? null;
  }

  private reindex() {
    this.index.clear();
    this.lsbIndex.clear();
    for (const [action, b] of Object.entries(this.map)) {
      this.index.set(addrKey(b), action);
      for (const x of b.extra ?? []) this.index.set(addrKey(x), action);
      if (b.type === "cc" && b.lsb != null) this.lsbIndex.set(`cc:${b.channel}:${b.lsb}`, action);
    }
  }

  private kindOf(action: string): MidiKind | null {
    const def = MIDI_ACTIONS.find((a) => a.id === action);
    if (def) return def.kind;
    // las acciones con script (script.*) son botones
    return action.startsWith("script.") ? "button" : null;
  }

  /** Quita `addr` de cualquier acción (un control solo puede tener una). */
  private release(addr: MidiAddress) {
    const k = addrKey(addr);
    for (const [a, b] of Object.entries(this.map)) {
      if (addrKey(b) === k) {
        const [first, ...rest] = b.extra ?? [];
        if (first) this.map[a] = { ...b, ...first, lsb: undefined, extra: rest.length ? rest : undefined };
        else delete this.map[a];
      } else if (b.extra?.some((x) => addrKey(x) === k)) {
        const extra = b.extra.filter((x) => addrKey(x) !== k);
        this.map[a] = { ...b, extra: extra.length ? extra : undefined };
      }
    }
  }

  private onMessage(e: { data: Uint8Array | null }) {
    const data = e.data;
    if (!data || data.length < 2) return;
    const status = data[0] & 0xf0;
    const channel = data[0] & 0x0f;
    const number = data[1];
    const value = data[2] ?? 0;
    let type: "note" | "cc";
    let pressed: boolean;
    if (status === 0x90) {
      type = "note";
      pressed = value > 0;
    } else if (status === 0x80) {
      type = "note";
      pressed = false;
    } else if (status === 0xb0) {
      type = "cc";
      pressed = value > 0;
    } else {
      return;
    }

    // parte fina de un fader recién aprendido
    const p = this.pendingLsb;
    if (p) {
      if (Date.now() >= p.until) this.pendingLsb = null;
      else if (type === "cc" && channel === p.channel && number === p.number) {
        const b = this.map[p.action];
        if (b) {
          this.map[p.action] = { ...b, lsb: number };
          this.reindex();
          this.onMapChanged?.();
        }
        this.pendingLsb = null;
        return;
      }
    }

    if (this.monitor?.({ type, channel, number, value, pressed })) return;

    if (this.learning) {
      // se aprende con el primer "apretar" o movimiento, no con la suelta
      if (type === "note" && !pressed) return;
      // la parte fina de un fader de 14 bits ya asignado no cuenta como control nuevo
      if (type === "cc" && this.lsbIndex.has(`cc:${channel}:${number}`)) return;
      const action = this.learning;
      const kind = this.kindOf(action);
      const b: MidiBinding = { type, channel, number };
      if (kind === "relative" && type === "cc") b.enc = looksOffset64(value) ? "offset64" : "twos";
      this.release(b);
      this.map[action] = b;
      this.reindex();
      this.learning = null;
      if (kind === "absolute" && type === "cc" && number < 32) {
        this.pendingLsb = { action, channel, number: number + 32, until: Date.now() + 150 };
      }
      this.onLearned?.(action, b);
      return;
    }

    const key = `${type}:${channel}:${number}`;
    const lsbAction = type === "cc" ? this.lsbIndex.get(key) : undefined;
    if (lsbAction) {
      // fader de 14 bits: parte gruesa (ya recibida) + fina
      const hi = this.msb.get(lsbAction) ?? 0;
      const v = (hi * 128 + value) / 16383;
      this.onEvent?.({ action: lsbAction, phase: "value", value: this.map[lsbAction]?.inv ? 1 - v : v });
      return;
    }
    const action = this.index.get(key);
    if (!action) return;
    const kind = this.kindOf(action);
    if (!kind) return;
    if (kind === "button") {
      this.onEvent?.({ action, phase: pressed ? "press" : "release" });
    } else if (kind === "absolute") {
      const b = this.map[action];
      let v: number;
      if (b?.lsb != null && key === addrKey(b)) {
        this.msb.set(action, value);
        // se manda ya la parte gruesa (por si la fina no llega); 127 = arriba del todo
        v = value === 127 ? 1 : (value * 128) / 16383;
      } else {
        v = value / 127;
      }
      this.onEvent?.({ action, phase: "value", value: b?.inv ? 1 - v : v });
    } else {
      const b = this.map[action];
      let enc = b?.enc ?? this.autoEnc.get(key);
      if (!enc) {
        // mapas viejos sin codificación: se decide con el primer paso
        enc = looksOffset64(value) ? "offset64" : "twos";
        this.autoEnc.set(key, enc);
      }
      const raw = decodeRelative(value, enc, this.lastAbs.get(key));
      if (enc === "absolute") this.lastAbs.set(key, value);
      // todo se lleva a 128 pasos por vuelta, que es lo que espera el despachador
      const delta = (raw * 128) / (b?.res && b.res > 0 ? b.res : 128);
      if (delta !== 0) this.onEvent?.({ action, phase: "delta", delta });
    }
  }

  /** Enciende/apaga las luces que cambiaron (manda solo las diferencias). */
  updateLeds(states: Record<string, boolean>) {
    if (!this.access) return;
    for (const [action, on] of Object.entries(states)) {
      const b = this.map[action];
      if (!b || this.ledState.get(action) === on) continue;
      this.ledState.set(action, on);
      const v = on ? (b.ledOn ?? 127) : (b.ledOff ?? 0);
      // los pads con un bloque de notas por modo se encienden en todos
      const targets = [b, ...(b.extra ?? []).filter((x) => x.type === b.type)];
      for (const t of targets) {
        const msg = [(t.type === "note" ? 0x90 : 0xb0) | t.channel, t.number, v & 127];
        this.access.outputs.forEach((out) => {
          try {
            out.send(msg);
          } catch {
            /* salida desconectada */
          }
        });
      }
    }
  }
}
