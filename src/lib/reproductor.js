import { useEffect, useMemo, useRef, useState } from 'react';
import { grabadora } from './grabadora.js';

const QUIETO = { id: null, sonando: false, posicionMs: 0, duracionMs: 0 };

/**
 * El reproductor de toda la app: lo comparten la ficha de cada grabación, la
 * lista y la barrita de "sonando".
 *
 * La pantalla se adelanta: al tocar algo se muestra ya el resultado, y el
 * nativo lo confirma después (abrir un audio largo tarda un momento). Cada orden
 * lleva un número: lo que conteste el nativo a una orden o consulta vieja se
 * descarta, así la posición nunca vuelve para atrás sola.
 */
export function useReproductor(onError) {
  const [rep, setRep] = useState(QUIETO);
  const error = useRef(onError);
  error.current = onError;
  const actual = useRef(rep);
  const orden = useRef(0);
  const pendientes = useRef(0);

  const control = useMemo(() => {
    const poner = (r) => {
      actual.current = r;
      setRep(r);
    };
    const mandar = async (adelanto, pedir) => {
      const n = ++orden.current;
      pendientes.current++;
      poner(adelanto);
      try {
        const r = await pedir();
        if (n === orden.current) poner(r);
      } catch (e) {
        error.current?.(String(e.message || e));
        const r = await grabadora.estadoReproduccion().catch(() => QUIETO);
        if (n === orden.current) poner(r);
      } finally {
        pendientes.current--;
      }
    };
    const c = {
      /** Ir a un punto. Sin `sonar`, sigue como estaba (sonando o en pausa). */
      ir(g, ms, sonar) {
        const r = actual.current;
        const esta = r.id === g.id;
        const total = (esta && r.duracionMs) || g.duracionMs;
        const desdeMs = Math.round(Math.max(0, Math.min(total, ms)));
        const suena = sonar ?? (esta && r.sonando);
        return mandar({ id: g.id, sonando: suena, posicionMs: desdeMs, duracionMs: total }, () =>
          grabadora.reproducir({ id: g.id, desdeMs, sonar: suena })
        );
      },
      /** Correrse desde donde está ahora: varios toques seguidos se suman. */
      saltar(g, ms) {
        const r = actual.current;
        return c.ir(g, (r.id === g.id ? r.posicionMs : 0) + ms);
      },
      alternar(g) {
        const r = actual.current;
        if (r.id !== g.id) return c.ir(g, 0, true);
        if (r.sonando) return mandar({ ...r, sonando: false }, () => grabadora.pausarReproduccion());
        const alFinal = r.duracionMs > 0 && r.posicionMs >= r.duracionMs;
        return mandar({ ...r, sonando: true, posicionMs: alFinal ? 0 : r.posicionMs }, () => grabadora.seguirReproduccion());
      },
      cerrar: () => mandar(QUIETO, () => grabadora.cerrarReproduccion()),
      pausar: () => actual.current.id && mandar({ ...actual.current, sonando: false }, () => grabadora.pausarReproduccion()),
      async consultar() {
        if (pendientes.current) return;
        const n = orden.current;
        const r = await grabadora.estadoReproduccion().catch(() => null);
        if (r && n === orden.current) poner(r);
      },
    };
    return c;
  }, []);

  // Mientras suena, la posición se pregunta seguido.
  useEffect(() => {
    if (!rep.sonando) return;
    const t = setInterval(control.consultar, 250);
    return () => clearInterval(t);
  }, [rep.sonando, control]);

  // Al salir de la app, que no siga sonando sola.
  useEffect(() => {
    const f = () => document.hidden && control.pausar();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [control]);

  return [rep, control];
}
