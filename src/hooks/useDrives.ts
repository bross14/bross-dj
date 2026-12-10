import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { LibraryTrack } from "../engine/audio";
import type { BrowseSource } from "../components/Browser";
import { isInside, moveFolders, movePath, moveTracks, type LibraryFolder, type PathMove } from "../library";

interface Args {
  folders: LibraryFolder[];
  setFolders: Dispatch<SetStateAction<LibraryFolder[]>>;
  setTracks: Dispatch<SetStateAction<LibraryTrack[]>>;
  setSource: Dispatch<SetStateAction<BrowseSource>>;
  notify: (msg: string) => void;
}

/** "E:\Musica" → "E:" para los avisos. */
const driveLabel = (p: string) => (/^[a-z]:/i.test(p) ? p.slice(0, 2).toUpperCase() : p);

/**
 * Pendrives y discos externos: detecta cuando un disco vuelve con otra letra
 * (lo reconoce el proceso principal por su número de serie) y actualiza las
 * rutas de la biblioteca sin perder análisis, cues ni listas. También dice qué
 * carpetas están desconectadas para mostrarlas en gris.
 */
export function useDrives({ folders, setFolders, setTracks, setSource, notify }: Args) {
  const [offline, setOffline] = useState<string[]>([]);
  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  const running = useRef<Promise<PathMove[]> | null>(null);
  // resultado de la última revisión, para el botón "Actualizar rutas"
  const offlineRef = useRef<string[]>([]);

  const apply = useCallback(
    (moves: PathMove[]) => {
      if (!moves.length) return;
      setFolders((prev) => moveFolders(prev, moves));
      setTracks((prev) => moveTracks(prev, moves));
      setSource((s) => {
        if (s.kind !== "folder") return s;
        const m = moves.find((x) => isInside(s.path, x.from));
        return m ? { kind: "folder", path: movePath(s.path, m.from, m.to) } : s;
      });
    },
    [setFolders, setTracks, setSource],
  );

  /** Busca discos con letra nueva y actualiza qué carpetas están conectadas. */
  const check = useCallback((): Promise<PathMove[]> => {
    if (running.current) return running.current;
    const bridge = window.bross;
    if (!bridge?.relocateDrives || !bridge.foldersOnline) return Promise.resolve([]);
    const job = (async () => {
      let moves: PathMove[] = [];
      try {
        moves = await bridge.relocateDrives!();
      } catch {
        moves = [];
      }
      if (moves.length) {
        apply(moves);
        const pairs = [...new Set(moves.map((m) => `${driveLabel(m.from)} → ${driveLabel(m.to)}`))];
        notify(`Disco reconectado con otra letra (${pairs.join(", ")}): la biblioteca se actualizó`);
      }
      const tops = moveFolders(foldersRef.current, moves)
        .filter((f) => !f.parent)
        .map((f) => f.path);
      try {
        const online = tops.length ? await bridge.foldersOnline!(tops) : [];
        const off = tops.filter((_, i) => online[i] === false);
        offlineRef.current = off;
        setOffline((prev) => (prev.join("\n") === off.join("\n") ? prev : off));
      } catch {
        /* sin respuesta: se deja como estaba */
      }
      return moves;
    })();
    running.current = job;
    void job.finally(() => {
      running.current = null;
    });
    return job;
  }, [apply, notify]);

  useEffect(() => {
    const first = window.setTimeout(() => void check(), 1500);
    // conectar un pendrive no avisa a la app: se revisa cada pocos segundos
    // (son unas pocas consultas al sistema de archivos) y al volver a la ventana
    const id = window.setInterval(() => void check(), 5000);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [check]);

  // carpetas agregadas o quitadas: se recalcula enseguida
  useEffect(() => {
    void check();
  }, [folders.length, check]);

  /** Botón "Actualizar rutas": busca ahora y explica el resultado. */
  const refresh = useCallback(async () => {
    // si había una revisión en curso, se espera y se hace otra completa
    if (running.current) await running.current.catch(() => undefined);
    const moves = await check();
    if (moves.length) return; // check() ya avisó qué disco cambió de letra
    const still = offlineRef.current.length;
    if (!still) {
      notify("Las carpetas están conectadas y sus rutas al día");
    } else {
      notify(
        `No se encontró ${still === 1 ? "el disco de la carpeta desconectada" : "el disco de las carpetas desconectadas"}. ` +
          `Conectá el pendrive y probá de nuevo, o elegí la carpeta y usá "Reubicar carpeta" si la música cambió de lugar.`,
      );
    }
  }, [check, notify]);

  return { offline, check, apply, refresh };
}
