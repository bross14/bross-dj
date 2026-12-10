// Exportar diagnóstico: un .zip con versión, sistema, ajustes de audio,
// dispositivos y errores recientes, para mandarlo cuando algo falla.
// El zip se arma acá (deflate de zlib) para no sumar dependencias.
const fs = require("fs");
const os = require("os");
const path = require("path");
const zlib = require("zlib");

// ── zip ──────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Fecha y hora en formato DOS (lo que guarda el zip). */
function dosTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/**
 * Arma un zip con `files` ({ name, data: string | Buffer }). Nombres en UTF-8.
 * Devuelve el Buffer del archivo completo.
 */
function buildZip(files, when = new Date()) {
  const { time, date } = dosTime(when);
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(String(f.name).replace(/\\/g, "/"), "utf8");
    const raw = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), "utf8");
    const packed = zlib.deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versión necesaria
    local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, packed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // hecho por
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    // extra, comentario, disco, atributos internos y externos: 0
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

// ── contenido ────────────────────────────────────────────────────────

/** Datos del sistema que el renderer no ve. */
function systemInfo(app) {
  const cpus = os.cpus();
  return {
    app: { name: app?.getName?.() ?? "BROSS DJ", version: app?.getVersion?.() ?? "?", packaged: !!app?.isPackaged },
    versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
    os: { platform: process.platform, release: os.release(), arch: process.arch, version: os.version?.() ?? "" },
    cpu: { model: cpus[0]?.model ?? "?", cores: cpus.length },
    memoryMB: { total: Math.round(os.totalmem() / 2 ** 20), free: Math.round(os.freemem() / 2 ** 20) },
    uptimeMin: Math.round(os.uptime() / 60),
    gpu: app?.getGPUFeatureStatus?.() ?? null,
  };
}

/**
 * Archivos del zip: sistema (de acá) más lo que manda el renderer
 * (`report`: objeto con ajustes, audio, dispositivos y errores).
 */
function diagnosticFiles(app, report, when = new Date()) {
  const sys = systemInfo(app);
  const r = report && typeof report === "object" ? report : {};
  const json = (v) => JSON.stringify(v ?? null, null, 2);
  const errors = Array.isArray(r.errors) ? r.errors.map(String) : [];
  const summary = [
    `BROSS DJ ${sys.app.version} — diagnóstico del ${when.toLocaleString()}`,
    `Windows ${sys.os.release} (${sys.os.arch}) · ${sys.cpu.model} × ${sys.cpu.cores} · ${sys.memoryMB.total} MB`,
    `Electron ${sys.versions.electron} / Chromium ${sys.versions.chrome}`,
    "",
    `Errores recientes: ${errors.length}`,
    `Cortes de audio en esta sesión: ${Array.isArray(r.glitches) ? r.glitches.length : 0}`,
    "",
    "Este archivo no incluye tu música, tu biblioteca ni contraseñas.",
  ].join("\r\n");
  return [
    { name: "LEEME.txt", data: summary },
    { name: "sistema.json", data: json(sys) },
    { name: "audio.json", data: json({ context: r.audio, devices: r.devices, glitches: r.glitches }) },
    { name: "ajustes.json", data: json(r.settings) },
    { name: "errores.txt", data: errors.length ? errors.join("\r\n") : "(sin errores)" },
  ];
}

function stamp(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function registerDiagnosticsIpc(ipcMain, { app, dialog, BrowserWindow }) {
  ipcMain.handle("bross:export-diagnostics", async (event, report) => {
    const when = new Date();
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined;
    const res = await dialog.showSaveDialog(win, {
      title: "Guardar diagnóstico",
      defaultPath: path.join(app.getPath("desktop"), `bross-diagnostico-${stamp(when)}.zip`),
      filters: [{ name: "Zip", extensions: ["zip"] }],
    });
    if (res.canceled || !res.filePath) return null;
    await fs.promises.writeFile(res.filePath, buildZip(diagnosticFiles(app, report, when), when));
    return res.filePath;
  });
}

module.exports = { buildZip, crc32, diagnosticFiles, registerDiagnosticsIpc };
