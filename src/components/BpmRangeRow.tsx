import { useEffect, useState } from "react";
import { parseBpmRules, validRange } from "../bpmRange";
import type { AudioPrefs } from "../settings";

interface Props {
  audio: AudioPrefs;
  onAudioChange: (patch: Partial<AudioPrefs>) => void;
  /** vuelve a aplicar el rango a los temas ya analizados */
  onApply?: () => void;
}

/**
 * Ajustes → Audio: rango de BPM preferido. Se edita en borrador y se guarda
 * al salir del campo, para no rechazar números a medio escribir.
 */
export function BpmRangeRow({ audio, onAudioChange, onApply }: Props) {
  const [min, setMin] = useState(String(audio.bpmMin));
  const [max, setMax] = useState(String(audio.bpmMax));
  const [rules, setRules] = useState(audio.bpmRules);
  useEffect(() => {
    setMin(String(audio.bpmMin));
    setMax(String(audio.bpmMax));
  }, [audio.bpmMin, audio.bpmMax]);
  useEffect(() => setRules(audio.bpmRules), [audio.bpmRules]);

  const range = { min: Number(min), max: Number(max) };
  const rangeOk = validRange(range);
  const { errors } = parseBpmRules(rules);

  const commitRange = () => {
    if (rangeOk) onAudioChange({ bpmMin: range.min, bpmMax: range.max });
  };

  return (
    <>
      <div className="settings-row">
        <div className="settings-label">
          <b>Rango de BPM preferido</b>
          <span>
            Si el análisis encuentra el doble o la mitad del tempo, elige la versión que cae en este rango (o la más
            cercana). Lo que corregiste a mano no se toca.
          </span>
          {!rangeOk ? <span className="settings-error">Rango inválido: entre 40 y 250, con el máximo mayor que el mínimo.</span> : null}
        </div>
        <div className="bpm-range">
          <input
            type="number"
            min={40}
            max={250}
            value={min}
            onChange={(e) => setMin(e.target.value)}
            onBlur={commitRange}
            aria-label="BPM mínimo"
          />
          <span>a</span>
          <input
            type="number"
            min={40}
            max={250}
            value={max}
            onChange={(e) => setMax(e.target.value)}
            onBlur={commitRange}
            aria-label="BPM máximo"
          />
        </div>
      </div>
      <div className="settings-row">
        <div className="settings-label">
          <b>Rangos por género</b>
          <span>Ej.: salsa 80-110; cumbia 85-120; dnb 160-180. Se busca el texto dentro del género del tema.</span>
          {errors.length ? <span className="settings-error">No se entendió: {errors.join(" · ")}</span> : null}
        </div>
        <div className="bpm-rules">
          <input
            type="text"
            value={rules}
            placeholder="salsa 80-110; dnb 160-180"
            onChange={(e) => setRules(e.target.value)}
            onBlur={() => onAudioChange({ bpmRules: rules })}
            aria-label="Rangos de BPM por género"
          />
          {onApply ? (
            <button
              type="button"
              className="settings-btn"
              onClick={onApply}
              title="Aplica el rango a los temas ya analizados de la biblioteca"
            >
              Aplicar a la biblioteca
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}
