// Panel fijo de pedidos y notas: queda abierto al costado mientras se pasa
// música, sin tener que entrar a Ajustes. Las notas se guardan solas.
import { useEffect, useRef, useState } from "react";
import type { SongRequest } from "../library";

const NOTES_KEY = "bross.notes.v1";

export function loadNotes(): string {
  try {
    return localStorage.getItem(NOTES_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveNotes(text: string) {
  try {
    localStorage.setItem(NOTES_KEY, text);
  } catch {
    /* sin almacenamiento */
  }
}

interface MemoPanelProps {
  requests: SongRequest[];
  onDismiss: (id: string) => void;
  onSearch: (text: string) => void;
  onClose: () => void;
}

export function MemoPanel({ requests, onDismiss, onSearch, onClose }: MemoPanelProps) {
  const [notes, setNotes] = useState(loadNotes);
  const timer = useRef<number | undefined>(undefined);
  // guarda medio segundo después de dejar de escribir (y al cerrar)
  useEffect(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => saveNotes(notes), 500);
    return () => window.clearTimeout(timer.current);
  }, [notes]);
  const notesRef = useRef(notes);
  notesRef.current = notes;
  useEffect(() => () => saveNotes(notesRef.current), []);

  return (
    <aside className="memo-panel" aria-label="Pedidos y notas">
      <header>
        <b>PEDIDOS Y NOTAS</b>
        <button type="button" className="memo-close" onClick={onClose} title="Cerrar (las notas quedan guardadas)">
          ✕
        </button>
      </header>
      <h4>Pedidos {requests.length ? `(${requests.length})` : ""}</h4>
      <div className="memo-requests">
        {requests.length ? (
          [...requests].reverse().map((r) => (
            <div className="memo-req" key={r.id}>
              <span data-no-i18n>
                <b>{r.song}</b>
                <em>
                  {r.name} · {new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </em>
              </span>
              <button type="button" onClick={() => onSearch(r.song)} title="Buscar en la biblioteca">
                ⌕
              </button>
              <button type="button" onClick={() => onDismiss(r.id)} title="Listo / descartar">
                ✕
              </button>
            </div>
          ))
        ) : (
          <p className="settings-note">Sin pedidos. Llegan desde la red local con el streaming encendido.</p>
        )}
      </div>
      <h4>Notas</h4>
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Brindis 23:30, el novio pide cumbia, no pasar…"
        spellCheck={false}
        aria-label="Notas del evento"
        data-no-i18n
      />
    </aside>
  );
}
