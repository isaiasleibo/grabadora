import { useEffect, useRef } from 'react';

export const BARRAS = 60;
const MUESTRA_MS = 32; // el grabador da una muestra cada 32 ms (cada lectura del micrófono)
const AGRUPAR = 3; // cada barra junta 3 muestras: avanza cada 96 ms y se ve más tranquila
const PASO_MS = MUESTRA_MS * AGRUPAR;
const COLCHON = 2; // barras guardadas para no quedarse sin nada que dibujar
const GANANCIA = 2.0; // cuánto crece la barra con el volumen (más bajo = menos sensible)
const ATRASO = 45; // con más muestras sin dibujar que estas, no vale la pena animarlas

/** Entra una barra por la derecha: el promedio (cuadrático) del volumen de sus muestras. */
function correr(barras, q) {
  let suma = 0;
  for (const v of q.splice(0, AGRUPAR)) suma += v * v;
  barras.copyWithin(0, 1);
  barras[BARRAS - 1] = Math.sqrt(suma / AGRUPAR);
}

/**
 * La onda: las muestras de volumen llegan del grabador de a tandas (cada vez que
 * se le pregunta) y se van dibujando de a una, a ritmo parejo, corriéndose de a
 * poco cuadro a cuadro. Si se juntan muchas, va un poco más rápido; si faltan,
 * más lento, en vez de trabarse.
 *
 * Lo dibujado vive afuera (`onda.barras`, en App): al volver a la pestaña o a la
 * app la onda ya está llena, y lo que se juntó mientras tanto entra de una.
 */
export default function Onda({ onda }) {
  const lienzo = useRef(null);

  useEffect(() => {
    const cv = lienzo.current;
    const ctx = cv.getContext('2d');
    const color = getComputedStyle(cv).getPropertyValue('--rojo').trim() || '#ff4d4f';
    let acumulado = 0;
    let antes = performance.now();
    let pedido = 0;

    const medir = () => {
      const dpr = window.devicePixelRatio || 1;
      cv.width = Math.round(cv.clientWidth * dpr);
      cv.height = Math.round(cv.clientHeight * dpr);
    };
    medir();
    window.addEventListener('resize', medir);

    const cuadro = (ahora) => {
      const dt = Math.min(100, ahora - antes);
      antes = ahora;
      const { barras, cola: q } = onda.current;
      if (q.length > ATRASO) {
        // Recién abierta, o vuelve de otro lado: se pone al día sin animar.
        while (q.length >= (COLCHON + 1) * AGRUPAR) correr(barras, q);
        acumulado = 0;
      }
      const listas = Math.floor(q.length / AGRUPAR);
      // Más rápido si sobran barras, más lento si escasean.
      const ritmo = Math.max(0.6, Math.min(2, 1 + (listas - COLCHON) * 0.15));
      if (listas > 0) acumulado += dt * ritmo;
      while (acumulado >= PASO_MS && q.length >= AGRUPAR) {
        acumulado -= PASO_MS;
        correr(barras, q);
      }
      if (q.length < AGRUPAR) acumulado = Math.min(acumulado, PASO_MS * 0.9);

      const W = cv.width;
      const H = cv.height;
      const paso = W / (BARRAS - 1);
      const ancho = paso * 0.58;
      const corrimiento = (acumulado / PASO_MS) * paso;
      const minimo = H * 0.06;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = color;
      for (let i = 0; i < BARRAS; i++) {
        const v = barras[i];
        const h = Math.min(H, minimo + Math.sqrt(v) * GANANCIA * (H - minimo));
        const x = i * paso - corrimiento;
        if (x + ancho < 0) continue;
        const y = (H - h) / 2;
        const r = Math.min(ancho / 2, h / 2);
        ctx.beginPath();
        ctx.roundRect(x, y, ancho, h, r);
        ctx.fill();
      }
      pedido = requestAnimationFrame(cuadro);
    };
    pedido = requestAnimationFrame(cuadro);
    return () => {
      cancelAnimationFrame(pedido);
      window.removeEventListener('resize', medir);
    };
  }, [onda]);

  return (
    <div className="onda" aria-hidden="true">
      <canvas ref={lienzo} />
    </div>
  );
}
