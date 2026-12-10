// Exportar diagnóstico: zip propio y contenido del reporte.
import { createRequire } from "module";
import path from "path";
import zlib from "zlib";
import { describe, expect, it } from "vitest";
import { recentErrors, logError, settingsSnapshot } from "../src/diagnostics";

const require = createRequire(import.meta.url);
const diag = require(path.resolve(__dirname, "../electron/diagnostics.cjs"));

/** Lector mínimo de zip (directorio central) para comprobar lo escrito. */
function readZip(buf: Buffer): Record<string, string> {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8");
    const lnlen = buf.readUInt16LE(off + 26);
    const data = zlib.inflateRawSync(buf.subarray(off + 30 + lnlen, off + 30 + lnlen + csize));
    expect(diag.crc32(data)).toBe(crc);
    out[name] = data.toString("utf8");
    p += 46 + nlen;
  }
  return out;
}

describe("diagnóstico", () => {
  it("crc32 conocido", () => {
    expect(diag.crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });

  it("arma un zip que se puede leer", () => {
    const zip = diag.buildZip([
      { name: "a.txt", data: "hola" },
      { name: "carpeta/ñandú.json", data: '{"x":1}' },
    ]);
    expect(readZip(zip)).toEqual({ "a.txt": "hola", "carpeta/ñandú.json": '{"x":1}' });
  });

  it("el reporte trae sistema, audio, ajustes y errores", () => {
    const files = diag.diagnosticFiles({ getVersion: () => "9.9.9", getName: () => "BROSS DJ" }, {
      audio: { sampleRate: 48000 },
      devices: [{ kind: "audiooutput", label: "Altavoces" }],
      settings: { "bross.settings.v1": { latency: "low" } },
      glitches: [{ at: 1 }],
      errors: ["boom"],
    });
    const byName = Object.fromEntries(files.map((f: { name: string; data: string }) => [f.name, f.data]));
    expect(Object.keys(byName).sort()).toEqual(["LEEME.txt", "ajustes.json", "audio.json", "errores.txt", "sistema.json"]);
    expect(byName["LEEME.txt"]).toContain("9.9.9");
    expect(byName["LEEME.txt"]).toContain("Cortes de audio en esta sesión: 1");
    expect(JSON.parse(byName["audio.json"]).devices[0].label).toBe("Altavoces");
    expect(byName["errores.txt"]).toBe("boom");
  });

  it("los ajustes van sin atajos y sin el streaming", () => {
    const store: Record<string, string> = {
      "bross.settings.v1": JSON.stringify({ latency: "low", shortcuts: { a: "b" } }),
      "bross.stream.v1": JSON.stringify({ password: "secreta" }),
    };
    const snap = settingsSnapshot({ getItem: (k) => store[k] ?? null });
    expect(snap).toEqual({ "bross.settings.v1": { latency: "low" } });
  });

  it("guarda los errores recientes", () => {
    logError("test", new Error("se rompió"));
    expect(recentErrors().at(-1)).toMatch(/\[test\] Error: se rompió/);
  });
});
