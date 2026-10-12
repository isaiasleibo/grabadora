import { useEffect, useMemo, useRef, useState } from 'react';
import { grabadora } from './grabadora.js';

const QUIETO = { id: null, sonando: false, posicionMs: 0, duracionMs: 0 };

/**
 * El reproductor de toda la app (antes vivía adentro de Grabaciones, y al
 * cerrar una grabación quedaba sonando sin forma de encontrarla). Lo comparten
 * la lista y la barrita de "sonando" que se ve desde cualquier pestaña.
 */
export function useReproductor(onError) {
  const [rep, setRep] = useState(QUIETO);
  const error = useRef(onError);
  error.current = onError;

  // Mientras suena, la posición se pregunta seguido.
  useEffect(() => {
    if (!rep.sonando) return;
    const t = setInterval(() => grabadora.estadoReproduccion().then(setRep).catch(() => {}), 250);
    return () => clearInterval(t);
  }, [rep.sonando]);

  // Al salir de la app, que no siga sonando sola.
  useEffect(() => {
    const f = () => document.hidden && grabadora.pausarReproduccion().then(setRep).catch(() => {});
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);

  const actual = useRef(rep);
  actual.current = rep;

  const control = useMemo(
    () => ({
      async ir(id, desdeMs, sonar = true) {
        try {
          setRep(await grabadora.reproducir({ id, desdeMs: Math.round(desdeMs), sonar }));
        } catch (e) {
          error.current?.(String(e.message || e));
        }
      },
      async alternar(id) {
        const r = actual.current;
        if (r.id !== id) return control.ir(id, 0);
        setRep(await (r.sonando ? grabadora.pausarReproduccion() : grabadora.seguirReproduccion()));
      },
      async cerrar() {
        setRep(await grabadora.cerrarReproduccion().catch(() => QUIETO));
      },
    }),
    []
  );

  return [rep, control];
}
