import { useEffect, useRef, useState } from 'react';
import { diaMes, hora, reloj } from './lib/formato.js';
import { tacto } from './lib/tacto.js';
import Entrada from './Entradas.jsx';
import Onda from './Onda.jsx';
import { Fila, Grupo } from './ui.jsx';
import { IconoEscudo, IconoPausa, IconoPlay } from './Iconos.jsx';

/** La pantalla de grabar: el reloj, la onda y los botones redondos, como el cronómetro del iPhone. */
export default function Grabar({ estado, onda, entradas, onElegir, onGrabar, onPausar, onDetener, ocupado, error, faltanClave, onBlindaje }) {
  if (!estado) return null;
  const { activa } = estado;
  const pausada = activa && !!estado.pausada;
  const problema = activa && (estado.problema || (!estado.grabando ? 'Retomando la grabación…' : null));

  let rotulo = 'Listo para grabar';
  if (activa) rotulo = pausada ? 'En pausa' : estado.grabando ? 'Grabando' : 'Retomando';

  return (
    <>
      <section className={`escena ${activa ? 'activa' : ''} ${pausada ? 'pausada' : ''}`}>
        <div className="rotulo">
          {activa && <span className="luz" />}
          {rotulo}
        </div>
        {activa ? (
          <Reloj inicio={estado.inicio} pausadoMs={estado.pausadoMs} pausaDesde={pausada ? estado.pausaDesde : 0} />
        ) : (
          <div className="reloj quieto">0:00</div>
        )}
        <div className="desde">
          {activa ? `Desde el ${diaMes(estado.inicio)} a las ${hora(estado.inicio)}` : 'Sigue aunque cierres la app'}
        </div>
        {activa ? <Onda onda={onda} /> : <div className="onda vacia" aria-hidden="true" />}

        {activa ? (
          <div className="mandos">
            <div className="mando">
              <button className="circulo gris" onClick={() => onPausar(!pausada)} disabled={ocupado} aria-label={pausada ? 'Reanudar' : 'Pausar'}>
                {pausada ? <IconoPlay /> : <IconoPausa />}
              </button>
              <span aria-hidden="true">{pausada ? 'Reanudar' : 'Pausar'}</span>
            </div>
            <Detener onListo={onDetener} disabled={ocupado} />
          </div>
        ) : (
          <div className="mandos">
            <div className="mando">
              <button className="circulo grabar" onClick={onGrabar} disabled={ocupado} aria-label="Grabar">
                <span className="disco" />
              </button>
              <span aria-hidden="true">{ocupado ? 'Arrancando…' : 'Tocá para grabar'}</span>
            </div>
          </div>
        )}
        {problema && <p className="aviso">{problema}</p>}
        {error && <p className="aviso mal">{error}</p>}
      </section>

      <Entrada info={entradas} estado={estado} onElegir={onElegir} />

      {faltanClave > 0 && (
        <Grupo>
          <Fila
            icono={<IconoEscudo />}
            color="naranja"
            nombre="La grabación podría cortarse"
            detalle={faltanClave === 1 ? 'Falta una protección clave' : `Faltan ${faltanClave} protecciones clave`}
            ir
            onClick={onBlindaje}
          />
        </Grupo>
      )}
    </>
  );
}

/**
 * El reloj de la grabación: cuenta lo grabado (las pausas no suman) y se
 * redibuja solo él, una vez por segundo. En pausa queda quieto.
 */
export function Reloj({ inicio, pausadoMs = 0, pausaDesde = 0, className = 'reloj' }) {
  const [, tic] = useState(0);
  const base = inicio + pausadoMs;
  useEffect(() => {
    if (pausaDesde) return;
    let t;
    const siguiente = () => {
      // Justo cuando cambia el segundo, para que no salte de a dos.
      t = setTimeout(() => {
        tic((n) => n + 1);
        siguiente();
      }, 1000 - ((Date.now() - base) % 1000) + 5);
    };
    siguiente();
    return () => clearTimeout(t);
  }, [base, pausaDesde]);
  return <span className={`${className} ${pausaDesde ? 'quieto' : ''}`}>{reloj((pausaDesde || Date.now()) - base)}</span>;
}

/** Detener pide mantener apretado 2 segundos: un toque sin querer no la corta. El aro se va llenando. */
function Detener({ onListo, disabled }) {
  const [apretando, setApretando] = useState(false);
  const t = useRef(null);

  const soltar = () => {
    clearTimeout(t.current);
    setApretando(false);
  };
  const apretar = (e) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setApretando(true);
    t.current = setTimeout(() => {
      setApretando(false);
      tacto.toque();
      onListo();
    }, 2000);
  };
  useEffect(() => () => clearTimeout(t.current), []);

  return (
    <div className="mando">
      <button
        className={`circulo grabar detener ${apretando ? 'apretando' : ''}`}
        onPointerDown={apretar}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onContextMenu={(e) => e.preventDefault()}
        disabled={disabled}
        aria-label="Mantené apretado para detener"
      >
        <svg className="carga" viewBox="0 0 88 88" aria-hidden="true">
          <circle cx="44" cy="44" r="42" pathLength="100" />
        </svg>
        <span className="disco" />
      </button>
      <span aria-hidden="true">{apretando ? 'Seguí apretando…' : 'Mantené para detener'}</span>
    </div>
  );
}
