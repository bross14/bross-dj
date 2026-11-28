import { describe, expect, it } from "vitest";
import { MidiController, type MidiEvent } from "../src/midi";
import { findPreset, MIDI_PRESETS, padsFollowScreen } from "../src/midiPresets";
import { dispatchMidi, midiLedStates, type MidiContext } from "../src/midiDispatch";
import { padLit, padPress, padRelease, stepPadPage, type PadHandlers, type PadPage } from "../src/padPages";
import type { DeckRuntime } from "../src/engine/audio";

const handlers = (calls: string[], over: Partial<PadHandlers> = {}): PadHandlers => {
  const log = (name: string) => (...a: unknown[]) => void calls.push(`${name}(${a.map((x) => JSON.stringify(x)).join(",")})`);
  return {
    runtime: { bpm: 128, playing: true },
    stems: { vocal: 1, bass: 1, perc: 1, instr: 1 },
    hotCue: log("hotCue"),
    hotCueClear: log("hotCueClear"),
    loopPad: log("loopPad"),
    rollStart: log("rollStart"),
    rollEnd: log("rollEnd"),
    slice: log("slice"),
    samplePlay: log("samplePlay"),
    sampleClear: log("sampleClear"),
    userPad: log("userPad"),
    setStems: log("setStems"),
    ...over,
  };
};

describe("pads según la página", () => {
  it("cada página hace lo suyo con el mismo pad", () => {
    const calls: string[] = [];
    const h = handlers(calls);
    for (const p of ["cue", "loop", "roll", "slicer", "sampler", "user"] as PadPage[]) padPress(p, 2, h);
    padPress("cue", 2, h, true);
    padPress("sampler", 2, h, true);
    padRelease("roll", 2, h);
    padRelease("cue", 2, h);
    expect(calls).toEqual([
      "hotCue(2)", "loopPad(1)", "rollStart(0.75)", "slice(2)", "samplePlay(2)", "userPad(2)",
      "hotCueClear(2)", "sampleClear(2)", "rollEnd()",
    ]);
  });

  it("stems: 1-4 sacan/ponen, 5-8 son presets", () => {
    const calls: string[] = [];
    const h = handlers(calls);
    padPress("stems", 0, h);
    padPress("stems", 4, h);
    expect(calls).toEqual([
      'setStems({"vocal":0,"bass":1,"perc":1,"instr":1})',
      'setStems({"vocal":1,"bass":0,"perc":0,"instr":0})',
    ]);
  });

  it("sin BPM o en pausa no hay roll ni loop", () => {
    const calls: string[] = [];
    const h = handlers(calls, { runtime: { bpm: null as unknown as number, playing: false } });
    padPress("roll", 0, h);
    padPress("loop", 0, h);
    padPress("slicer", 0, h);
    expect(calls).toEqual([]);
  });

  it("luces por página", () => {
    const runtime = { cues: [1, null, null, null, null, null, null, null], loopStart: 3, loopBeats: 4, rolling: true, rollBeats: 2, bpm: 120 } as never;
    expect(padLit("cue", 0, { runtime })).toBe(true);
    expect(padLit("cue", 1, { runtime })).toBe(false);
    expect(padLit("loop", 4, { runtime })).toBe(true);
    expect(padLit("roll", 4, { runtime })).toBe(true);
    expect(padLit("sampler", 0, { runtime, samples: [{} as never, null] })).toBe(true);
    expect(padLit("sampler", 1, { runtime, samples: [{} as never, null] })).toBe(false);
  });

  it("siguiente/anterior dan la vuelta", () => {
    expect(stepPadPage("cue", 1)).toBe("roll");
    expect(stepPadPage("cue", -1)).toBe("user");
  });
});

describe("pads de la consola", () => {
  const ctx = (calls: string[]) =>
    ({
      onPad: (d: string, i: number, ph: string) => calls.push(`pad ${d}${i} ${ph}`),
      onPadPage: (d: string, p: unknown) => calls.push(`page ${d} ${p}`),
    }) as unknown as MidiContext;

  it("pads y botones de modo llegan a la página de la pantalla", () => {
    const calls: string[] = [];
    const c = ctx(calls);
    const ev: MidiEvent[] = [
      { action: "deckA.pad3", phase: "press" },
      { action: "deckA.pad3", phase: "release" },
      { action: "deckB.pageRoll", phase: "press" },
      { action: "deckB.pageRoll", phase: "release" },
      { action: "deckA.pageNext", phase: "press" },
      { action: "deckA.pagePrev", phase: "press" },
    ];
    for (const e of ev) dispatchMidi(e, c);
    expect(calls).toEqual(["pad A2 press", "pad A2 release", "page B roll", "page A 1", "page A -1"]);
  });

  it("luces: pads según la página y el botón de modo activo", () => {
    const deck = { loaded: true, playing: false, atCue: false, cueHeld: false, slip: false, loopStart: null, cues: [5, null, null, null, null, null, null, null] } as unknown as DeckRuntime;
    const fxOff = { echo: { on: false }, reverse: { on: false }, brake: { on: false } } as never;
    const both = <T,>(v: T) => ({ A: v, B: v });
    const st = midiLedStates({
      rt: both(deck), synced: both(false), keyLock: both(false), vinyl: both(false), fx: both(fxOff), cues: both(false), now: 0,
      pads: { A: { page: "cue" }, B: { page: "sampler", samples: [null, {} as never] } },
    });
    expect([st["deckA.pad1"], st["deckA.pad2"], st["deckA.pageCue"], st["deckA.pageRoll"]]).toEqual([true, false, true, false]);
    expect([st["deckB.pad1"], st["deckB.pad2"], st["deckB.pageSampler"]]).toEqual([false, true, true]);
  });

  it("DDJ-FLX4: el pad 1 en cualquier modo de la consola es el pad 1 de la pantalla", () => {
    const m = new MidiController(findPreset("DDJ-FLX4")!.map);
    const events: MidiEvent[] = [];
    m.onEvent = (e) => events.push(e);
    const msg = (...b: number[]) => (m as unknown as { onMessage(e: { data: Uint8Array }): void }).onMessage({ data: Uint8Array.from(b) });
    msg(0x97, 0x00, 127); // HOT CUE
    msg(0x97, 0x60, 127); // BEAT LOOP
    msg(0x97, 0x30, 127); // SAMPLER
    msg(0x90, 0x6d, 127); // botón BEAT LOOP
    expect(events.map((e) => e.action)).toEqual(["deckA.pad1", "deckA.pad1", "deckA.pad1", "deckA.pageLoop"]);
  });

  it("todos los presets usan pads que siguen la pantalla", () => {
    for (const p of MIDI_PRESETS) {
      expect(Object.keys(p.map).some((k) => /\.hot\d$/.test(k)), p.name).toBe(false);
    }
    expect(padsFollowScreen({ "deckA.hot2": { type: "note", channel: 0, number: 1 } })).toEqual({
      "deckA.pad2": { type: "note", channel: 0, number: 1 },
    });
  });

  it("las luces de los pads van a todos los bloques de notas", () => {
    const sent: number[][] = [];
    const m = new MidiController(findPreset("Inpulse 200")!.map);
    (m as unknown as { access: unknown }).access = { outputs: new Map([["o", { send: (x: number[]) => sent.push(x) }]]) };
    m.updateLeds({ "deckA.pad1": true });
    expect(sent).toEqual([[0x96, 0x00, 127], [0x96, 0x10, 127], [0x96, 0x30, 127]]);
  });
});

describe("volumen de auriculares", () => {
  it("la perilla de la consola llega al volumen de auriculares", () => {
    const m = new MidiController(findPreset("Mixtrack Pro FX")!.map);
    const events: MidiEvent[] = [];
    m.onEvent = (e) => events.push(e);
    (m as unknown as { onMessage(e: { data: Uint8Array }): void }).onMessage({ data: Uint8Array.from([0xbe, 0x2f, 127]) });
    expect(events).toEqual([{ action: "mixer.cueLevel", phase: "value", value: 1 }]);
    const patches: unknown[] = [];
    dispatchMidi(events[0], { patchAudio: (p: unknown) => patches.push(p) } as unknown as MidiContext);
    expect(patches).toEqual([{ cueLevel: 1 }]);
  });

  it("los presets que la tienen la traen (DDJ-400 en 14 bits)", () => {
    expect(findPreset("DDJ-400")!.map["mixer.cueLevel"]).toEqual({ type: "cc", channel: 6, number: 0x0d, lsb: 0x2d });
    expect(MIDI_PRESETS.filter((p) => p.map["mixer.cueLevel"]).length).toBeGreaterThanOrEqual(17);
  });
});

describe("Pioneer DDJ-SX2", () => {
  it("se reconoce aparte de la DDJ-SX", () => {
    expect(findPreset("PIONEER DDJ-SX2")?.id).toBe("pioneer-ddj-sx2");
    expect(findPreset("DDJ-SX2 MIDI 1")?.id).toBe("pioneer-ddj-sx2");
    expect(findPreset("PIONEER DDJ-SX")?.id).toBe("pioneer-ddj-sx");
  });

  it("maneja el deck con mensajes reales", () => {
    const m = new MidiController(findPreset("DDJ-SX2")!.map);
    const events: MidiEvent[] = [];
    m.onEvent = (e) => events.push(e);
    const msg = (...b: number[]) => (m as unknown as { onMessage(e: { data: Uint8Array }): void }).onMessage({ data: Uint8Array.from(b) });
    msg(0x91, 0x0b, 127); // PLAY deck 2
    msg(0x98, 0x10, 127); // pad 1 del deck 2 en modo ROLL
    msg(0x90, 0x1e, 127); // botón ROLL del deck 1
    msg(0xb0, 0x22, 66); // jog del deck 1 tocado (centrado en 64)
    msg(0x90, 0x35, 127); // tocar el plato sin modo vinilo
    expect(events).toEqual([
      { action: "deckB.play", phase: "press" },
      { action: "deckB.pad1", phase: "press" },
      { action: "deckA.pageRoll", phase: "press" },
      { action: "deckA.jog", phase: "delta", delta: (2 * 128) / 2048 },
      { action: "deckA.jogTouch", phase: "press" },
    ]);
  });
});
