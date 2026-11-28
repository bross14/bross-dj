import { useCallback, useEffect, useRef, useState } from "react";
import { MIDI_ACTIONS, actionLabel, bindingLabel, type MidiBinding, type MidiMap, type RawMidi } from "../midi";
import { WIZARD_STEPS, inferInvert, inferJog, kindOf, stepPrompt } from "../midiWizard";

export interface MidiLearnApi {
  learn: (action: string | null, done?: (action: string, b: MidiBinding) => void) => void;
  monitor: (fn: ((m: RawMidi) => boolean | void) | null) => void;
  patch: (action: string, patch: Partial<MidiBinding>) => void;
  /** acción que tiene asignado un control físico */
  actionFor: (m: RawMidi) => string | null;
}

type Phase = "waiting" | "sampling";

/**
 * Aprender un control "con ayuda": además de la dirección, mira unos pasos
 * más para saber cómo manda el jog (codificación) y si un fader está al revés.
 */
export function useGuidedLearn(api: MidiLearnApi) {
  const [state, setState] = useState<{ action: string; phase: Phase } | null>(null);
  const timer = useRef(0);
  const apiRef = useRef(api);
  apiRef.current = api;

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    apiRef.current.monitor(null);
    apiRef.current.learn(null);
    setState(null);
  }, []);

  useEffect(() => cancel, [cancel]);

  const start = useCallback(
    (action: string, onDone?: (b: MidiBinding) => void) => {
      cancel();
      setState({ action, phase: "waiting" });
      apiRef.current.learn(action, (a, b) => {
        const kind = kindOf(a);
        if (kind === "button" || b.type !== "cc") {
          setState(null);
          onDone?.(b);
          return;
        }
        // se siguen leyendo los pasos del mismo control (sin que actúe)
        setState({ action: a, phase: "sampling" });
        const samples: number[] = [];
        let finished = false;
        const finish = () => {
          if (finished) return;
          finished = true;
          window.clearTimeout(timer.current);
          apiRef.current.monitor(null);
          let result: Partial<MidiBinding> = {};
          if (kind === "relative") {
            const enc = inferJog(samples);
            if (enc) result = { enc };
          } else {
            const inv = inferInvert(samples);
            if (inv != null) result = { inv: inv || undefined };
          }
          if (Object.keys(result).length) apiRef.current.patch(a, result);
          setState(null);
          onDone?.({ ...b, ...result });
        };
        apiRef.current.monitor((m) => {
          if (m.type !== "cc" || m.channel !== b.channel) return false;
          if (m.number === b.number) {
            samples.push(m.value);
            if (samples.length >= (kind === "relative" ? 10 : 6)) finish();
            return true;
          }
          // parte fina de un fader de 14 bits
          return m.number === b.number + 32;
        });
        timer.current = window.setTimeout(finish, 2500);
      });
    },
    [cancel],
  );

  return { state, start, cancel };
}

const GROUPS = Array.from(new Set(MIDI_ACTIONS.map((a) => a.group)));

/** Lista de acciones agrupada (para elegir a mano). */
function ActionSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Acción a asignar">
      <option value="">Elegí una acción…</option>
      {GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {MIDI_ACTIONS.filter((a) => a.group === g).map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

const groupOf = (id: string) => id.split(".")[0];

interface WizardProps {
  available: boolean;
  connected: boolean;
  map: MidiMap;
  api: MidiLearnApi;
  /** cierra Ajustes y deja elegir el control en la pantalla */
  onPickOnScreen: () => void;
}

type Mode = { kind: "idle" } | { kind: "steps"; index: number; done: number } | { kind: "single"; action: string; result: MidiBinding | null } | { kind: "identify"; last: RawMidi | null };

/** Asistente: mapear paso a paso, cambiar un control o ver qué hace cada uno. */
export function MidiWizard({ available, connected, map, api, onPickOnScreen }: WizardProps) {
  const [mode, setMode] = useState<Mode>({ kind: "idle" });
  const guided = useGuidedLearn(api);
  const apiRef = useRef(api);
  apiRef.current = api;

  // paso a paso: cada paso empieza a escuchar solo
  const stepIndex = mode.kind === "steps" ? mode.index : -1;
  useEffect(() => {
    if (stepIndex < 0) return;
    if (stepIndex >= WIZARD_STEPS.length) return;
    const action = WIZARD_STEPS[stepIndex];
    guided.start(action, () => {
      window.setTimeout(() => setMode((m) => (m.kind === "steps" && m.index === stepIndex ? { ...m, index: m.index + 1, done: m.done + 1 } : m)), 350);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex]);

  // ¿qué hace este control?
  const identifying = mode.kind === "identify";
  useEffect(() => {
    if (!identifying) return;
    let lastNote = "";
    apiRef.current.monitor((m) => {
      // se ignora la suelta de los botones para que quede lo que se apretó
      const k = `${m.type}:${m.channel}:${m.number}`;
      if (m.type === "note" && !m.pressed && k === lastNote) return true;
      lastNote = k;
      setMode((cur) => (cur.kind === "identify" ? { kind: "identify", last: m } : cur));
      return true;
    });
    return () => apiRef.current.monitor(null);
  }, [identifying]);

  const stop = () => {
    guided.cancel();
    setMode({ kind: "idle" });
  };

  const status = guided.state
    ? guided.state.phase === "waiting"
      ? "Esperando que muevas el control…"
      : "Leyendo el movimiento… seguí un poco más"
    : null;

  if (!available) return null;

  return (
    <div className="midi-wizard" role="region" aria-label="Asistente de mapeo">
      <h3>Asistente</h3>
      {mode.kind === "idle" ? (
        <>
          <p className="settings-note">
            {connected
              ? "Te guía control por control. Detecta solo cómo manda el jog y si un fader está al revés."
              : "Conectá la consola para usar el asistente."}
          </p>
          <div className="settings-inline">
            <button type="button" className="settings-btn primary" disabled={!connected} onClick={() => setMode({ kind: "steps", index: 0, done: 0 })}>
              Mapear paso a paso
            </button>
            <button type="button" className="settings-btn" disabled={!connected} onClick={() => setMode({ kind: "single", action: "", result: null })}>
              Cambiar un control
            </button>
            <button type="button" className="settings-btn" disabled={!connected} onClick={onPickOnScreen}>
              Elegir en la pantalla
            </button>
            <button type="button" className="settings-btn" disabled={!connected} onClick={() => setMode({ kind: "identify", last: null })}>
              ¿Qué hace este control?
            </button>
          </div>
        </>
      ) : null}

      {mode.kind === "steps" ? (
        mode.index >= WIZARD_STEPS.length ? (
          <>
            <p className="wiz-prompt">Listo: {mode.done} controles asignados.</p>
            <button type="button" className="settings-btn primary" onClick={stop}>
              Terminar
            </button>
          </>
        ) : (
          <>
            <div className="wiz-progress" aria-hidden>
              <span style={{ width: `${(mode.index / WIZARD_STEPS.length) * 100}%` }} />
            </div>
            <p className="settings-note">
              Paso {mode.index + 1} de {WIZARD_STEPS.length} · {actionLabel(WIZARD_STEPS[mode.index])}
            </p>
            <p className="wiz-prompt">{stepPrompt(WIZARD_STEPS[mode.index])}</p>
            <p className="settings-note">
              {status ?? "✓"} · Ahora: {bindingLabel(map[WIZARD_STEPS[mode.index]])}
            </p>
            <div className="settings-inline">
              <button type="button" className="settings-btn" disabled={mode.index === 0} onClick={() => setMode({ ...mode, index: mode.index - 1 })}>
                ← Atrás
              </button>
              <button type="button" className="settings-btn" onClick={() => setMode({ ...mode, index: mode.index + 1 })} title="La consola no tiene este control">
                Saltar
              </button>
              <button
                type="button"
                className="settings-btn"
                title="Saltar lo que queda de este deck o del mezclador"
                onClick={() => {
                  const g = groupOf(WIZARD_STEPS[mode.index]);
                  let i = mode.index;
                  while (i < WIZARD_STEPS.length && groupOf(WIZARD_STEPS[i]) === g) i++;
                  setMode({ ...mode, index: i });
                }}
              >
                Saltar sección
              </button>
              <button type="button" className="settings-btn" onClick={stop}>
                Terminar
              </button>
            </div>
          </>
        )
      ) : null}

      {mode.kind === "single" ? (
        <>
          <div className="settings-inline">
            <ActionSelect
              value={mode.action}
              onChange={(action) => {
                setMode({ kind: "single", action, result: null });
                if (action) guided.start(action, (b) => setMode({ kind: "single", action, result: b }));
                else guided.cancel();
              }}
            />
            <button type="button" className="settings-btn" onClick={onPickOnScreen} title="Hacé clic en el botón de la pantalla en vez de buscarlo en la lista">
              Elegir en la pantalla
            </button>
          </div>
          {mode.action ? (
            mode.result ? (
              <p className="wiz-prompt">
                ✓ {actionLabel(mode.action)} → {bindingLabel(mode.result)}
                {mode.result.inv ? " (invertido)" : ""}
              </p>
            ) : (
              <>
                <p className="wiz-prompt">{stepPrompt(mode.action)}</p>
                <p className="settings-note">{status}</p>
              </>
            )
          ) : (
            <p className="settings-note">Buscá la acción en la lista o elegila haciendo clic en la pantalla.</p>
          )}
          <button type="button" className="settings-btn" onClick={stop}>
            Terminar
          </button>
        </>
      ) : null}

      {mode.kind === "identify" ? (
        <>
          <p className="wiz-prompt">
            {mode.last
              ? `${bindingLabel(mode.last)} → ${(() => {
                  const a = api.actionFor(mode.last);
                  return a ? actionLabel(a) : "sin asignar";
                })()}`
              : "Mové o apretá cualquier control de la consola."}
          </p>
          <p className="settings-note">Mientras esto está abierto los controles no hacen nada.</p>
          <button type="button" className="settings-btn" onClick={stop}>
            Terminar
          </button>
        </>
      ) : null}
    </div>
  );
}

/** Acción de un elemento de la pantalla marcado con data-midi. */
export function midiActionAt(el: Element | null): string | null {
  const tagged = el?.closest<HTMLElement>("[data-midi]");
  const v = tagged?.dataset.midi;
  if (!v) return null;
  if (!v.startsWith(".")) return v;
  const deck = tagged!.closest<HTMLElement>("[data-deck]")?.dataset.deck;
  return deck ? `deck${deck}${v}` : null;
}

interface PickerProps {
  api: MidiLearnApi;
  onClose: () => void;
  onBackToSettings: () => void;
}

/**
 * Elegir con el mouse: una capa transparente sobre la app marca el control
 * que está debajo del puntero; al hacer clic se asigna (sin que el botón actúe).
 */
export function MidiPicker({ api, onClose, onBackToSettings }: PickerProps) {
  const layer = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ action: string | null; rect: DOMRect | null }>({ action: null, rect: null });
  const [picked, setPicked] = useState<{ action: string; result: MidiBinding | null } | null>(null);
  const guided = useGuidedLearn(api);

  const under = (x: number, y: number) => {
    for (const el of document.elementsFromPoint(x, y)) {
      if (layer.current?.contains(el) || el.closest(".midi-pickbar")) continue;
      const action = midiActionAt(el);
      if (action) return { action, rect: el.closest("[data-midi]")!.getBoundingClientRect() };
      return { action: null, rect: null };
    }
    return { action: null, rect: null };
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const waiting = picked && !picked.result;

  return (
    <>
      <div
        ref={layer}
        className="midi-picklayer"
        onPointerMove={(e) => !waiting && setHover(under(e.clientX, e.clientY))}
        onPointerLeave={() => !waiting && setHover({ action: null, rect: null })}
        onClick={(e) => {
          const h = under(e.clientX, e.clientY);
          if (!h.action) return;
          const action = h.action;
          setHover(h);
          setPicked({ action, result: null });
          guided.start(action, (b) => setPicked({ action, result: b }));
        }}
      >
        {hover.rect ? (
          <div
            className={`midi-pickbox${waiting ? " locked" : ""}`}
            style={{ left: hover.rect.left - 3, top: hover.rect.top - 3, width: hover.rect.width + 6, height: hover.rect.height + 6 }}
          >
            {hover.action ? <span>{actionLabel(hover.action)}</span> : null}
          </div>
        ) : null}
      </div>
      <div className="midi-pickbar" role="dialog" aria-label="Elegir control en la pantalla">
        <span className="midi-picktext">
          {!picked
            ? "Hacé clic en el botón, perilla o fader de la pantalla que querés manejar con la consola."
            : picked.result
              ? `✓ ${actionLabel(picked.action)} → ${bindingLabel(picked.result)}. Podés elegir otro.`
              : `${actionLabel(picked.action)}: ${stepPrompt(picked.action)}${guided.state?.phase === "sampling" ? " (leyendo…)" : ""}`}
        </span>
        {waiting ? (
          <button
            type="button"
            className="settings-btn"
            onClick={() => {
              guided.cancel();
              setPicked(null);
            }}
          >
            Elegir otro
          </button>
        ) : null}
        <button type="button" className="settings-btn" onClick={onBackToSettings}>
          Volver a Ajustes
        </button>
        <button type="button" className="settings-btn primary" onClick={onClose}>
          Listo
        </button>
      </div>
    </>
  );
}
