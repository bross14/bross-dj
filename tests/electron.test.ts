// Módulos del proceso principal de Electron (CommonJS, sin Electron real).
import { createRequire } from "module";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const root = path.resolve(__dirname, "..");
import { execFileSync } from "child_process";
const { isWithin, createRootStore, driveOf, swapPrefix } = require(path.join(root, "electron/folders.cjs"));
const { serveDist } = require(path.join(root, "electron/serve.cjs"));
const { wavHeader } = require(path.join(root, "electron/recorder.cjs"));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bross-test-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("carpetas autorizadas", () => {
  it("isWithin no confunde carpetas con prefijo parecido", () => {
    expect(isWithin(path.join(tmp, "Musica", "a.mp3"), path.join(tmp, "Musica"))).toBe(true);
    expect(isWithin(path.join(tmp, "MusicaVieja", "a.mp3"), path.join(tmp, "Musica"))).toBe(false);
    expect(isWithin(path.join(tmp, "Musica", "..", "x.mp3"), path.join(tmp, "Musica"))).toBe(false);
  });

  it("la migración de carpetas es única", () => {
    const store = createRootStore(path.join(tmp, "roots.json"));
    expect(store.migrate([path.join(tmp, "A")])).toBe(true);
    expect(store.migrate(["C:\\"])).toBe(false);
    expect(store.allows(path.join(tmp, "A", "b.mp3"))).toBe(true);
    expect(store.allows("C:\\Windows\\x.mp3")).toBe(false);
  });
});

describe("discos que cambian de letra", () => {
  it("driveOf y swapPrefix", () => {
    expect(driveOf("e:\\Musica\\a.mp3")).toBe("E:\\");
    expect(driveOf("\\\\servidor\\musica")).toBe(null);
    expect(swapPrefix("E:\\Musica\\House\\a.mp3", "E:\\", "F:\\")).toBe("F:\\Musica\\House\\a.mp3");
    expect(swapPrefix("E:\\Musica", "E:\\Musica", "D:\\Copia")).toBe("D:\\Copia");
    expect(swapPrefix("E:\\Otra\\a.mp3", "E:\\Musica", "D:\\Copia")).toBe("E:\\Otra\\a.mp3");
  });

  // simula un pendrive con subst: la misma carpeta montada con una letra y
  // después con otra (mismo número de serie, porque es el mismo volumen)
  const free = (skip = "") => {
    for (const l of "ZYXWVUTSRQPONMLKJ") {
      if (`${l}:` !== skip && !fs.existsSync(`${l}:\\`)) return `${l}:`;
    }
    return null;
  };
  const subst = (...args: string[]) => execFileSync("subst", args, { stdio: "ignore" });
  it.runIf(process.platform === "win32")("reconoce el disco en su letra nueva y actualiza la carpeta", async () => {
    const usb = path.join(tmp, "usb");
    fs.mkdirSync(path.join(usb, "Musica"), { recursive: true });
    fs.writeFileSync(path.join(usb, "Musica", "a.mp3"), "x");
    const first = free();
    if (!first) return;
    subst(first, usb);
    let second: string | null = null;
    try {
      const file = path.join(tmp, "roots-usb.json");
      const store = createRootStore(file);
      store.add(`${first}\\Musica`);
      expect(await store.online([`${first}\\Musica`])).toEqual([true]);
      // se desconecta y vuelve con otra letra
      subst(first, "/D");
      expect(await store.online([`${first}\\Musica`])).toEqual([false]);
      second = free(first);
      if (!second) return;
      subst(second, usb);
      // se relee del archivo, como al abrir la app de nuevo
      const again = createRootStore(file);
      const moves = await again.relocate();
      expect(moves).toEqual([{ from: `${first}\\Musica`, to: `${second}\\Musica` }]);
      expect(again.allows(`${second}\\Musica\\a.mp3`)).toBe(true);
      expect(again.allows(`${first}\\Musica\\a.mp3`)).toBe(false);
      expect(await again.online([`${second}\\Musica`])).toEqual([true]);
      // sin cambios, no hay nada que mover
      expect(await again.relocate()).toEqual([]);
    } finally {
      for (const l of [first, second]) {
        try {
          if (l) subst(l, "/D");
        } catch {
          /* ya estaba desmontada */
        }
      }
    }
  });
});

describe("servidor local de la app", () => {
  it("solo entrega dist/ y valida el Host", async () => {
    const dist = path.join(tmp, "dist");
    fs.mkdirSync(dist);
    fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html>ok");
    fs.writeFileSync(path.join(tmp, "secreto.txt"), "no");
    const { url, legacyUrl, server } = await serveDist(dist);
    const port = Number(new URL(url).port);
    // la app se abre como localhost (YouTube rechaza los orígenes que son una IP)
    expect(new URL(url).hostname).toBe("localhost");
    expect(new URL(legacyUrl).hostname).toBe("127.0.0.1");
    const get = (p: string, host = `127.0.0.1:${port}`) =>
      new Promise<number>((resolve) =>
        http.get({ host: "127.0.0.1", port, path: p, headers: { Host: host } }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }),
      );
    expect(await get("/")).toBe(200);
    expect(await get("/", `localhost:${port}`)).toBe(200);
    expect(await get("/__storage", `127.0.0.1:${port}`)).toBe(200);
    expect(await get("/", `localhost.evil.example:${port}`)).toBe(403);
    expect(await get("/..%2fsecreto.txt")).toBe(404);
    expect(await get("/", "evil.example")).toBe(403);
    expect(await get("/nada.js")).toBe(404);
    server.close();
  });
});

describe("grabación", () => {
  it("encabezado WAV con los tamaños correctos", () => {
    const h: Buffer = wavHeader(48000, 2, 1000);
    expect(h.toString("ascii", 0, 4)).toBe("RIFF");
    expect(h.readUInt32LE(4)).toBe(1036);
    expect(h.readUInt32LE(24)).toBe(48000);
    expect(h.readUInt16LE(32)).toBe(4);
    expect(h.readUInt32LE(40)).toBe(1000);
  });
});
