// Diagnóstico: guarda los últimos errores de la app y arma el reporte que
// se exporta como .zip (Ajustes → Audio → Exportar diagnóstico).

const MAX = 100;
const recent: string[] = [];

function push(kind: string, text: string) {
  const line = `${new Date().toISOString()} [${kind}] ${text}`.slice(0, 2000);
  recent.push(line);
  if (recent.length > MAX) recent.splice(0, recent.length - MAX);
}

function describe(v: unknown): string {
  if (v instanceof Error) return `${v.name}: ${v.message}${v.stack ? `\n${v.stack}` : ""}`;
  if (typeof v === "string") return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

let installed = false;

/** Empieza a juntar errores (una vez, al arrancar). */
export function installErrorLog() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) => push("error", e.error ? describe(e.error) : `${e.message} (${e.filename}:${e.lineno})`));
  window.addEventListener("unhandledrejection", (e) => push("promesa", describe(e.reason)));
  const orig = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    push("console", args.map(describe).join(" "));
    orig(...args);
  };
}

/** Copia de los errores recientes (más viejo primero). */
export function recentErrors(): string[] {
  return recent.slice();
}

/** Solo para tests. */
export function logError(kind: string, v: unknown) {
  push(kind, describe(v));
}

// claves de localStorage que van al reporte: ajustes de audio e interfaz.
// El streaming queda afuera (tiene contraseñas del servidor).
const SETTINGS_KEYS = ["bross.settings.v1", "bross.ui.v1"];

/** Ajustes guardados, sin los atajos (largos y sin interés para un fallo de audio). */
export function settingsSnapshot(storage: Pick<Storage, "getItem"> = localStorage): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of SETTINGS_KEYS) {
    try {
      const raw = storage.getItem(k);
      if (!raw) continue;
      const v = JSON.parse(raw);
      if (v && typeof v === "object") {
        const { shortcuts: _s, ...rest } = v as Record<string, unknown>;
        out[k] = rest;
      }
    } catch {
      out[k] = "(ilegible)";
    }
  }
  return out;
}

/** Dispositivos de audio (nombre y tipo; los ids no sirven en otra PC). */
export async function audioDevices(): Promise<{ kind: string; label: string }[]> {
  try {
    const list = await navigator.mediaDevices?.enumerateDevices?.();
    return (list ?? [])
      .filter((d) => d.kind === "audiooutput" || d.kind === "audioinput")
      .map((d) => ({ kind: d.kind, label: d.label || "(sin nombre)" }));
  } catch {
    return [];
  }
}
