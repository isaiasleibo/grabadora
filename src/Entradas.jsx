import { useEffect, useRef, useState } from 'react';
import { hora } from './lib/formato.js';

/**
 * Elegir por dónde entra el sonido. Siempre hay una elegida: si la guardada no
 * está conectada, se marca la predeterminada del teléfono.
 */
export function ListaEntradas({ entradas, predeterminada, elegida, actual, onElegir }) {
  const opciones = entradas.map((e) => ({
    ...e,
    detalle: e.bluetooth
      ? 'Abre el micrófono de los auriculares (calidad de llamada). Lo que suene en el teléfono también puede salir por ellos.'
      : null,
  }));
  const sel = entradas.some((e) => e.clave === elegida) ? elegida : predeterminada;
  return (
    <ul className="entradas" role="radiogroup" aria-label="Entrada de audio">
      {opciones.map((o) => (
        <li key={o.clave}>
          <button
            role="radio"
            aria-checked={sel === o.clave}
            className={`entrada ${sel === o.clave ? 'elegida' : ''}`}
            onClick={() => onElegir(o.clave)}
          >
            <span className="radio" aria-hidden="true" />
            <span className="texto-entrada">
              <span className="nombre-entrada">
                {o.nombre}
                {o.clave === predeterminada && <span className="chapa">predeterminada</span>}
                {actual && o.clave === actual && <span className="chapa en-uso">en uso</span>}
              </span>
              {o.detalle && <span className="detalle-entrada">{o.detalle}</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Antes de grabar: la lista a la vista. */
export function PanelEntradas({ info, estado, onElegir }) {
  if (!info) return null;
  return (
    <section className="panel">
      <div className="titulo-seccion">
        <h2>Entrada de audio</h2>
      </div>
      <p className="bajada">Por dónde va a entrar el sonido.</p>
      <ListaEntradas
        entradas={info.entradas}
        predeterminada={info.predeterminada}
        elegida={estado?.elegida}
        onElegir={onElegir}
      />
    </section>
  );
}

/**
 * Grabando: por dónde está entrando el sonido de verdad, un aviso si cambió
 * (se conectó o desconectó algo), y el botón para cambiarla sin cortar.
 */
export function EntradaEnVivo({ info, estado, onElegir }) {
  const [abierto, setAbierto] = useState(false);
  const [cambio, setCambio] = useState(null);
  const previa = useRef(null);

  useEffect(() => {
    const k = estado.entradaClave;
    if (!k) return;
    if (previa.current && previa.current.clave !== k) {
      setCambio({ de: previa.current.nombre, a: estado.entradaNombre, t: Date.now() });
    }
    previa.current = { clave: k, nombre: estado.entradaNombre };
  }, [estado.entradaClave, estado.entradaNombre]);

  // El aviso de cambio se queda un rato y se va solo.
  useEffect(() => {
    if (!cambio) return;
    const t = setTimeout(() => setCambio(null), 60000);
    return () => clearTimeout(t);
  }, [cambio]);

  const esPre = info && estado.entradaClave === info.predeterminada;
  const noEsLaElegida = !estado.elegidaDisponible;

  return (
    <div className="en-vivo-entrada">
      <div className="fila-entrada">
        <span className="icono-entrada" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="9" y="3" width="6" height="11.5" rx="3" fill="currentColor" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
        <span className="cual">
          <span className="rotulo-chico">Entrada</span>
          <span className="nombre-actual">
            {estado.entradaNombre || 'Averiguando…'}
            {esPre && <span className="chapa">predeterminada</span>}
          </span>
        </span>
        <button className="boton secundario" onClick={() => setAbierto(true)} disabled={!info}>
          Cambiar
        </button>
      </div>

      {cambio && (
        <button className="aviso cambio-entrada" onClick={() => setCambio(null)}>
          La entrada cambió a las {hora(cambio.t)}: {cambio.de} → <strong>{cambio.a}</strong>
        </button>
      )}
      {noEsLaElegida && (
        <p className="aviso">La entrada que elegiste se desconectó. Mientras tanto sigue grabando con la que tenga Android; cuando vuelva, la toma sola.</p>
      )}

      {abierto && info && (
        <div className="velo" onClick={() => setAbierto(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>Cambiar la entrada</h3>
            <p>La grabación no se corta: sigue por la nueva.</p>
            <ListaEntradas
              entradas={info.entradas}
              predeterminada={info.predeterminada}
              elegida={estado.elegida}
              actual={estado.entradaClave}
              onElegir={(k) => {
                onElegir(k);
                setAbierto(false);
              }}
            />
            <div className="botones-modal uno">
              <button className="boton secundario" onClick={() => setAbierto(false)}>
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
