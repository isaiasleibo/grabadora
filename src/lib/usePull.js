import { useCallback, useEffect, useRef, useState } from 'react';
import { tacto } from './tacto.js';

/**
 * Tirar para abajo y soltar, arriba de todo, para recargar. Es el de Contame,
 * adaptado: allá la lista scrollea adentro de una caja; acá scrollea la página
 * entera, así que se mira `window.scrollY` y se mueve el `<main>`.
 *
 * LA GOMA: lo arrastrado no es lo que se mueve (poco más de la mitad, con tope).
 * EL MÍNIMO: aunque recargar tarde un instante, el aro gira un poco más de un
 * segundo, para que se vea que pasó algo.
 * MIENTRAS EL DEDO ESTÁ APOYADO, REACT NO SE ENTERA: la distancia se escribe a
 * mano sobre los nodos que se mueven; en el estado queda solo `cargando`.
 */

const GATILLO = 62; // cuánto arrastrar (ya con la goma) para que al soltar recargue
const TOPE = 92; // lo más que se corre la pantalla
const GOMA = 0.55; // cuánto de lo arrastrado se mueve
const APOYO = 56; // dónde se queda mientras recarga
const MINIMO = 1200; // lo mínimo que gira

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {{current: HTMLElement|null}} ref  lo que se corre con el dedo (el contenido)
 * @param {() => Promise<any>|any} onRefresh  qué hacer al soltar pasado el gatillo
 */
export function usePull(ref, onRefresh) {
  const [cargando, setCargando] = useState(false);
  const cajaRef = useRef(null);
  const aroRef = useRef(null);
  const g = useRef({ y: 0, d: 0, activo: false, pasado: false, cargando: false });
  const hacer = useRef(onRefresh);
  hacer.current = onRefresh;

  const pintar = useCallback(
    (d, tirando) => {
      const transform = d ? `translateY(${d}px)` : '';
      const transition = tirando ? 'none' : '';
      for (const nodo of [ref.current, cajaRef.current]) {
        if (!nodo) continue;
        nodo.style.transform = transform;
        nodo.style.transition = transition;
      }
      if (cajaRef.current) cajaRef.current.classList.toggle('listo', g.current.cargando || d >= GATILLO);
      // Mientras gira lo maneja la animación de CSS. Ángulo y largo del arco van
      // en variables y no en `transform` (en el WebView un transform en línea le
      // gana a la animación y el aro queda clavado).
      if (aroRef.current && !g.current.cargando) {
        const aro = aroRef.current.style;
        aro.opacity = String(Math.min(1, d / 46));
        aro.setProperty('--giro', `${Math.round(d * 4)}deg`);
        aro.setProperty('--largo', String(Math.round(8 + 64 * Math.min(1, d / GATILLO))));
      }
    },
    [ref]
  );

  const soltar = useCallback(async () => {
    const d = g.current.d;
    g.current.activo = false;
    g.current.d = 0;
    if (d < GATILLO) {
      pintar(0, false);
      return;
    }
    g.current.cargando = true;
    setCargando(true);
    pintar(APOYO, false);
    try {
      await Promise.all([hacer.current(), esperar(MINIMO)]);
    } catch {
      // si falla, igual vuelve: los errores los cuenta cada pantalla
    }
    g.current.cargando = false;
    setCargando(false);
    pintar(0, false);
    if (aroRef.current) {
      aroRef.current.style.opacity = '0';
      aroRef.current.style.removeProperty('--giro');
      aroRef.current.style.removeProperty('--largo');
    }
  }, [pintar]);

  useEffect(() => {
    // "Arriba de todo" es a menos de un pixel: el scroll queda a veces en fracciones.
    const arriba = () => window.scrollY < 1;
    // Un toque adentro de un modal o de la barra de "sonando" no es el gesto.
    const fuera = (e) => e.target.closest?.('.velo, .sonando, .navegacion, .barra');

    const empezar = (e) => {
      if (g.current.cargando || e.touches.length !== 1 || !arriba() || fuera(e)) return;
      g.current.y = e.touches[0].clientY;
      g.current.activo = true;
      g.current.pasado = false;
    };
    const mover = (e) => {
      if (!g.current.activo) return;
      const dy = e.touches[0].clientY - g.current.y;
      if (!arriba()) {
        g.current.activo = false;
        g.current.d = 0;
        pintar(0, false);
        return;
      }
      // Para arriba no es nada todavía (el dedo a veces tiembla antes de bajar).
      if (dy <= 0) {
        if (g.current.d) {
          g.current.d = 0;
          pintar(0, true);
        }
        return;
      }
      if (e.cancelable) e.preventDefault();
      const d = Math.min(TOPE, dy * GOMA);
      // Un golpecito al cruzar el gatillo: soltando ahí, recarga.
      if (d >= GATILLO && !g.current.pasado) {
        g.current.pasado = true;
        tacto.toque();
      }
      if (d < GATILLO) g.current.pasado = false;
      g.current.d = d;
      pintar(d, true);
    };
    const terminar = () => {
      if (g.current.activo) soltar();
    };

    window.addEventListener('touchstart', empezar, { passive: true });
    window.addEventListener('touchmove', mover, { passive: false });
    window.addEventListener('touchend', terminar);
    window.addEventListener('touchcancel', terminar);
    return () => {
      window.removeEventListener('touchstart', empezar);
      window.removeEventListener('touchmove', mover);
      window.removeEventListener('touchend', terminar);
      window.removeEventListener('touchcancel', terminar);
    };
  }, [soltar, pintar]);

  return { cargando, cajaRef, aroRef };
}
