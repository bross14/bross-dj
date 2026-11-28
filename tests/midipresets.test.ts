import { describe, expect, it } from "vitest";
import { MIDI_ACTIONS, MidiController, decodeRelative, guessJogEncoding, sanitizeMidiMap, type MidiEvent, type MidiMap } from "../src/midi";
import { MIDI_PRESETS, detectPreset, findPreset } from "../src/midiPresets";
import { inferInvert, stepPrompt, WIZARD_STEPS } from "../src/midiWizard";
import { resolveProfile } from "../src/hooks/useMidiController";

const msg = (m: MidiController, ...b: number[]) =>
  (m as unknown as { onMessage(e: { data: Uint8Array }): void }).onMessage({ data: Uint8Array.from(b) });

const collect = (map: MidiMap) => {
  const m = new MidiController(map);
  const events: MidiEvent[] = [];
  m.onEvent = (e) => events.push(e);
  return { m, events };
};

describe("jog: codificaciones", () => {
  it("decodifica cada formato", () => {
    expect([decodeRelative(1, "twos"), decodeRelative(127, "twos"), decodeRelative(126, "twos")]).toEqual([1, -1, -2]);
    expect([decodeRelative(65, "offset64"), decodeRelative(63, "offset64"), decodeRelative(64, "offset64")]).toEqual([1, -1, 0]);
    expect([decodeRelative(3, "signbit"), decodeRelative(65, "signbit"), decodeRelative(67, "signbit")]).toEqual([3, -1, -3]);
    expect([decodeRelative(10, "absolute", 8), decodeRelative(1, "absolute", 126), decodeRelative(126, "absolute", 1)]).toEqual([2, 3, -3]);
  });

  it("adivina la codificación girando hacia adelante", () => {
    expect(guessJogEncoding([1, 1, 2, 1, 3, 2, 1, 1])).toBe("twos");
    expect(guessJogEncoding([65, 65, 66, 65, 67, 66])).toBe("offset64");
    expect(guessJogEncoding([1, 2, 3, 4, 5, 6, 7, 8])).toBe("twos");
    expect(guessJogEncoding([40, 42, 44, 46, 48, 50, 52, 54, 56])).toBe("absolute");
    expect(guessJogEncoding([110, 115, 120, 125, 2, 7, 30, 35])).toBe("absolute");
  });

  it("un jog Pioneer (centrado en 64) ya no gira al revés", () => {
    const { m, events } = collect({ "deckA.jog": { type: "cc", channel: 0, number: 0x22, enc: "offset64" } });
    msg(m, 0xb0, 0x22, 65);
    msg(m, 0xb0, 0x22, 62);
    expect(events).toEqual([
      { action: "deckA.jog", phase: "delta", delta: 1 },
      { action: "deckA.jog", phase: "delta", delta: -2 },
    ]);
  });

  it("mapas viejos sin codificación: se detecta con el primer paso", () => {
    const { m, events } = collect({ "deckA.jog": { type: "cc", channel: 0, number: 33 } });
    msg(m, 0xb0, 33, 66);
    msg(m, 0xb0, 33, 63);
    expect(events.map((e) => (e as { delta: number }).delta)).toEqual([2, -1]);
  });

  it("al aprender un jog que manda 65 queda como centrado en 64", () => {
    const m = new MidiController({});
    m.learn("deckB.jog");
    msg(m, 0xb1, 0x21, 65);
    expect(m.getMap()["deckB.jog"]).toMatchObject({ enc: "offset64" });
  });

  it("los pasos se llevan a 128 por vuelta y cuentan todas las direcciones del jog", () => {
    const { m, events } = collect({
      "deckA.jog": { type: "cc", channel: 0, number: 0x22, enc: "offset64", res: 720, extra: [{ type: "cc", channel: 0, number: 0x21 }] },
    });
    msg(m, 0xb0, 0x22, 64 + 45);
    msg(m, 0xb0, 0x21, 64 - 45);
    expect(events).toEqual([
      { action: "deckA.jog", phase: "delta", delta: 8 },
      { action: "deckA.jog", phase: "delta", delta: -8 },
    ]);
  });
});

describe("faders de 14 bits e invertidos", () => {
  it("combina parte gruesa y fina", () => {
    const { m, events } = collect({ "deckA.volume": { type: "cc", channel: 0, number: 0x13, lsb: 0x33 } });
    msg(m, 0xb0, 0x13, 64);
    msg(m, 0xb0, 0x33, 0);
    msg(m, 0xb0, 0x13, 127);
    msg(m, 0xb0, 0x33, 127);
    const v = events.map((e) => (e as { value: number }).value);
    expect(v[1]).toBeCloseTo(8192 / 16383, 5);
    expect(v[3]).toBe(1);
  });

  it("invierte el sentido", () => {
    const { m, events } = collect({ "deckA.pitch": { type: "cc", channel: 0, number: 9, inv: true } });
    msg(m, 0xb0, 9, 127);
    expect(events).toEqual([{ action: "deckA.pitch", phase: "value", value: 0 }]);
  });

  it("al aprender un CC detecta solo su parte fina", () => {
    const m = new MidiController({});
    let changed = 0;
    m.onMapChanged = () => changed++;
    m.learn("deckA.volume");
    msg(m, 0xb0, 0x13, 50);
    msg(m, 0xb0, 0x33, 10);
    expect(m.getMap()["deckA.volume"]).toEqual({ type: "cc", channel: 0, number: 0x13, lsb: 0x33 });
    expect(changed).toBe(1);
  });

  it("los valores de luz se respetan", () => {
    const sent: number[][] = [];
    const m = new MidiController({ "deckA.play": { type: "note", channel: 0, number: 0, ledOff: 1 } });
    (m as unknown as { access: unknown }).access = { outputs: new Map([["o", { send: (x: number[]) => sent.push(x) }]]) };
    m.updateLeds({ "deckA.play": false });
    expect(sent).toEqual([[0x90, 0, 1]]);
  });
});

describe("presets de fábrica", () => {
  const ids = new Set(MIDI_ACTIONS.map((a) => a.id));

  it("solo usan acciones que existen y quedan iguales al pasar por el filtro", () => {
    for (const p of MIDI_PRESETS) {
      for (const k of Object.keys(p.map)) expect(ids.has(k), `${p.name}: ${k}`).toBe(true);
      expect(sanitizeMidiMap(p.map)).toEqual(p.map);
      expect(Object.keys(p.map).length, p.name).toBeGreaterThanOrEqual(15);
    }
  });

  it("todo jog dice cómo manda los pasos y todo fader es CC", () => {
    for (const p of MIDI_PRESETS) {
      for (const [action, b] of Object.entries(p.map)) {
        const kind = MIDI_ACTIONS.find((a) => a.id === action)!.kind;
        if (kind !== "button") expect(b.type, `${p.name}: ${action}`).toBe("cc");
        if (kind === "relative") expect(b.enc, `${p.name}: ${action}`).toBeDefined();
      }
    }
  });

  it("ningún control físico tiene dos acciones", () => {
    for (const p of MIDI_PRESETS) {
      const seen = new Map<string, string>();
      for (const [action, b] of Object.entries(p.map)) {
        const addrs = [b, ...(b.extra ?? [])].map((x) => `${x.type}:${x.channel}:${x.number}`);
        if (b.lsb != null) addrs.push(`cc:${b.channel}:${b.lsb}`);
        for (const a of addrs) {
          expect(seen.get(a), `${p.name}: ${a} en ${action} y ${seen.get(a)}`).toBeUndefined();
          seen.set(a, action);
        }
      }
    }
  });

  it("reconoce los nombres de puerto", () => {
    expect(findPreset("DDJ-FLX4")?.id).toBe("pioneer-ddj-flx4");
    expect(findPreset("DDJ-400 MIDI 1")?.id).toBe("pioneer-ddj-400");
    expect(findPreset("DJControl Inpulse 300")?.id).toBe("hercules-inpulse-300");
    expect(findPreset("Hercules DJControl Inpulse 200 MIDI")?.id).toBe("hercules-inpulse-200");
    expect(findPreset("Numark Mixtrack Pro FX")?.id).toBe("numark-mixtrack-pro-fx");
    expect(findPreset("Mixtrack Platinum FX")?.id).toBe("numark-mixtrack-platinum-fx");
    expect(findPreset("Arturia KeyStep")).toBeNull();
    const ids = (names: string[]) => names.map((n) => findPreset(n)?.id ?? null);
    expect(ids(["DDJ-SB", "DDJ-SB2", "PIONEER DDJ-SB3", "DDJ-SX", "DDJ-200", "CDJ-2000", "CDJ-850", "CDJ-350"])).toEqual([
      "pioneer-ddj-sb", "pioneer-ddj-sb2", "pioneer-ddj-sb3", "pioneer-ddj-sx", "pioneer-ddj-200",
      "pioneer-cdj-2000", "pioneer-cdj-850", "pioneer-cdj-350",
    ]);
    expect(
      ids(["Numark MIXTRACK", "Numark Mixtrack Pro", "MixTrack Pro II", "Mixtrack Pro 3", "Mixtrack Platinum", "Mixtrack Platinum FX", "Mixtrack Pro FX"]),
    ).toEqual([
      "numark-mixtrack", "numark-mixtrack-pro", "numark-mixtrack-2", "numark-mixtrack-3",
      "numark-mixtrack-platinum", "numark-mixtrack-platinum-fx", "numark-mixtrack-pro-fx",
    ]);
    expect(ids(["DJ2GO2 Touch", "Numark DJ2Go", "NS6II", "NS4FX", "Numark NS7", "Party Mix", "Omni Control", "Total Control", "Mixstream Pro", "iDJ Live II"])).toEqual([
      "numark-dj2go2-touch", "numark-dj2go", "numark-ns6ii", "numark-ns4fx", "numark-ns7", "numark-party-mix",
      "numark-omni-control", "numark-total-control", "numark-mixstream-pro", "numark-idj-live-ii",
    ]);
    // ids únicos
    expect(new Set(MIDI_PRESETS.map((p) => p.id)).size).toBe(MIDI_PRESETS.length);
    expect(detectPreset(["Arturia KeyStep", "DDJ-FLX4"])?.device).toBe("DDJ-FLX4");
  });

  it("el preset del DDJ-FLX4 maneja el deck con mensajes reales", () => {
    const { m, events } = collect(findPreset("DDJ-FLX4")!.map);
    msg(m, 0x91, 0x0b, 127); // PLAY deck 2
    msg(m, 0x97, 0x02, 127); // pad 3 deck 1
    msg(m, 0xb1, 0x23, 66); // jog deck 2
    expect(events).toEqual([
      { action: "deckB.play", phase: "press" },
      { action: "deckA.hot3", phase: "press" },
      { action: "deckB.jog", phase: "delta", delta: (2 * 128) / 720 },
    ]);
  });
});

describe("detección automática", () => {
  const flx = findPreset("DDJ-FLX4")!;

  it("primera vez: carga el preset", () => {
    const r = resolveProfile(["DDJ-FLX4"], {}, {});
    expect(r.map).toBe(flx.map);
    expect(r.profile).toMatchObject({ key: flx.id, factory: true, offered: false });
  });

  it("con un mapeo propio guardado para esa consola usa ese", () => {
    const mine = { "deckA.play": { type: "note" as const, channel: 0, number: 1 } };
    const r = resolveProfile(["DDJ-FLX4"], { [flx.id]: mine }, {});
    expect(r.map).toBe(mine);
    expect(r.profile?.factory).toBe(false);
  });

  it("no pisa un mapeo armado a mano: lo ofrece", () => {
    const hand = { "deckA.play": { type: "note" as const, channel: 3, number: 3 } };
    const r = resolveProfile(["DDJ-FLX4"], {}, hand);
    expect(r.map).toBeNull();
    expect(r.profile?.offered).toBe(true);
  });

  it("consola sin preset: usa lo que guardó el asistente", () => {
    const saved = { "deckA.play": { type: "note" as const, channel: 0, number: 7 } };
    const r = resolveProfile(["Mi Consola"], { "device:Mi Consola": saved }, {});
    expect(r.map).toBe(saved);
    expect(r.profile?.preset).toBeNull();
    expect(resolveProfile([], {}, {}).profile).toBeNull();
  });
});

describe("asistente", () => {
  it("cada paso tiene una instrucción clara", () => {
    for (const s of WIZARD_STEPS) expect(stepPrompt(s)).not.toBe(s);
    expect(stepPrompt("deckA.jog")).toMatch(/izquierdo/);
    expect(stepPrompt("deckB.pitch")).toMatch(/derecho.*\+/);
  });

  it("detecta un fader al revés", () => {
    expect(inferInvert([10, 20, 30])).toBe(false);
    expect(inferInvert([90, 70, 40])).toBe(true);
    expect(inferInvert([50])).toBeNull();
  });
});
