// Modo evento: detección de cortes de audio a partir de playbackStats.
import { describe, expect, it } from "vitest";
import { detectGlitch, glitchMessage, glitchesForRecording, type AudioGlitch } from "../src/eventMode";

const c = (underrunEvents: number, underrunDuration: number) => ({ underrunEvents, underrunDuration });

describe("modo evento", () => {
  it("detecta cortes nuevos con su duración", () => {
    expect(detectGlitch(c(0, 0), c(0, 0), "master", 1)).toBeNull();
    expect(detectGlitch(c(3, 0.01), c(5, 0.0526), "master", 7)).toEqual({ at: 7, output: "master", events: 2, ms: 43 });
  });

  it("no inventa cortes si no hay datos o la salida se reabrió", () => {
    expect(detectGlitch(null, c(4, 1), "master", 1)).toBeNull();
    expect(detectGlitch(c(4, 1), null, "cue", 1)).toBeNull();
    expect(detectGlitch(c(9, 2), c(0, 0), "master", 1)).toBeNull();
  });

  it("arma un aviso claro", () => {
    expect(glitchMessage({ at: 0, output: "master", events: 1, ms: 20 })).toContain("un corte de audio en master (20 ms)");
    expect(glitchMessage({ at: 0, output: "cue", events: 3, ms: 5 })).toContain("3 cortes de audio en auriculares");
  });

  it("solo pasa a la grabación los cortes del master dentro de ella", () => {
    const g: AudioGlitch[] = [
      { at: 500, output: "master", events: 1, ms: 10 },
      { at: 2500, output: "master", events: 2, ms: 30 },
      { at: 3000, output: "cue", events: 1, ms: 10 },
      { at: 9000, output: "master", events: 1, ms: 10 },
    ];
    expect(glitchesForRecording(g, 1000, 5000)).toEqual([{ sec: 1.5, ms: 30, events: 2 }]);
  });
});
