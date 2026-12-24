import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconoCerrar, IconoIr, IconoTilde, IconoVolver } from './Iconos.jsx';

/** Las piezas de estilo iPhone que comparten todas las pantallas (las mismas de Contame). */

/* ---------- las capas abiertas ---------- */

// El botón atrás de Android cierra de a una: cada hoja o alerta se anota acá al
// abrirse y se borra al cerrarse.
const capas = [];

/** Cierra la capa de más arriba. Devuelve false si no había ninguna. */
export function cerrarCapa() {
  const f = capas.at(-1);
  if (!f) return false;
  f();
  return true;
}

function useCapa(cerrar) {
  const ref = useRef(cerrar);
  ref.current = cerrar;
  useEffect(() => {
    const f = () => ref.current();
    capas.push(f);
    // La pantalla de atrás no se mueve mientras haya algo encima.
    document.documentElement.classList.add('con-capa');
    return () => {
      capas.splice(capas.indexOf(f), 1);
      if (!capas.length) document.documentElement.classList.remove('con-capa');
    };
  }, []);
}

/* ---------- la hoja ---------- */

/**
 * La hoja que sube desde abajo. Se cierra con la X, tocando afuera, con el
 * botón atrás o arrastrándola de la cabecera. Con `onVolver` muestra la flecha,
 * y atrás o tocar afuera retroceden un paso en vez de cerrarla.
 *
 * Va en un portal: las pestañas se animan con `transform`, y adentro de eso un
 * `position: fixed` se mide contra la pestaña y no contra la pantalla.
 */
export function Hoja({ titulo, onCerrar, onVolver, paso = '', children }) {
  const [cerrando, setCerrando] = useState(false);
  const caja = useRef(null);
  const cuerpo = useRef(null);
  const gesto = useRef(null);
  const afuera = useRef(false);
  const salir = () => setCerrando(true);
  const atras = () => (onVolver ? onVolver() : salir());
  useCapa(atras);

  // Avisa al terminar de bajar. Por tiempo y no por `animationend`: con las
  // animaciones apagadas en el teléfono ese aviso puede no llegar.
  const fin = useRef(onCerrar);
  fin.current = onCerrar;
  useEffect(() => {
    if (!cerrando) return;
    const t = setTimeout(() => fin.current(), 210);
    return () => clearTimeout(t);
  }, [cerrando]);

  // Al pasar a otro paso, el contenido arranca de arriba.
  useEffect(() => {
    if (cuerpo.current) cuerpo.current.scrollTop = 0;
  }, [paso]);

  // El dedo manda directo sobre el nodo, sin pasar por React.
  const tomar = (e) => {
    if (e.target.closest('button')) return;
    gesto.current = { y: e.clientY, d: 0, t: performance.now() };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    caja.current.style.transition = 'none';
  };
  const mover = (e) => {
    if (!gesto.current) return;
    gesto.current.d = Math.max(0, e.clientY - gesto.current.y);
    caja.current.style.transform = `translateY(${gesto.current.d}px)`;
  };
  const soltar = () => {
    const g = gesto.current;
    if (!g) return;
    gesto.current = null;
    caja.current.style.transition = '';
    const velocidad = g.d / Math.max(1, performance.now() - g.t);
    if (g.d > 110 || (g.d > 30 && velocidad > 0.6)) {
      caja.current.style.transform = 'translateY(100%)';
      salir();
    } else caja.current.style.transform = '';
  };

  return createPortal(
    <div
      className={`velo ${cerrando ? 'cerrando' : ''}`}
      // Solo si el toque empezó afuera: si no, el dedo que abrió la hoja la cerraba al levantarse.
      onPointerDown={(e) => (afuera.current = e.target === e.currentTarget)}
      onClick={(e) => e.target === e.currentTarget && afuera.current && atras()}
    >
      <div className="hoja" ref={caja} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="agarre" onPointerDown={tomar} onPointerMove={mover} onPointerUp={soltar} onPointerCancel={soltar}>
          <div className="manija" />
          <div className="cabeza-hoja">
            {onVolver && (
              <button className="redondo volver" onClick={onVolver} aria-label="Volver">
                <IconoVolver />
              </button>
            )}
            <h2>{titulo}</h2>
            <button className="redondo cerrar" onClick={salir} aria-label="Cerrar">
              <IconoCerrar />
            </button>
          </div>
        </div>
        <div className="cuerpo-hoja" ref={cuerpo}>
          <div className={paso ? 'paso adentro' : 'paso'} key={paso}>
            {children}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ---------- la alerta ---------- */

/** El cartel del medio: título, una línea y dos botones. `invertida` los da vuelta (un doble toque apurado cae en "no"). */
export function Alerta({ titulo, texto, accion, no = 'Cancelar', peligro, invertida, onSi, onNo }) {
  useCapa(onNo);
  return createPortal(
    <div className="velo medio" onClick={(e) => e.target === e.currentTarget && onNo()}>
      <div className="alerta" role="alertdialog" aria-modal="true" aria-label={titulo}>
        <h2>{titulo}</h2>
        {texto && <p>{texto}</p>}
        <div className={`botones-alerta ${invertida ? 'invertida' : ''}`}>
          <button onClick={onNo} autoFocus>
            {no}
          </button>
          <button className={peligro ? 'si peligro' : 'si'} onClick={onSi}>
            {accion}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ---------- grupos y filas ---------- */

/** Un grupo de filas de iOS, con su encabezado afuera y la letra chica abajo. */
export function Grupo({ titulo, dato, pie, className = '', children }) {
  return (
    <section className={`grupo ${className}`}>
      {titulo && (
        <header className="titulo-grupo">
          <h2>{titulo}</h2>
          {dato && <span>{dato}</span>}
        </header>
      )}
      <div className="filas">{children}</div>
      {pie && <p className="pie-grupo">{pie}</p>}
    </section>
  );
}

/**
 * Una fila: el cuadradito de color, el nombre con su línea gris, el valor a la
 * derecha. Con `onClick` es un botón, y con `ir` lleva la flechita.
 */
export function Fila({ icono, color, nombre, detalle, valor, tono = '', ir, tilde, onClick, disabled, ...resto }) {
  const Caja = onClick ? 'button' : 'div';
  return (
    <Caja className={`fila ${tono} ${icono ? 'con-icono' : ''}`} onClick={onClick} disabled={onClick ? disabled : undefined} {...resto}>
      {icono && (
        <span className="cuadradito" style={color ? { background: `var(--${color})` } : undefined}>
          {icono}
        </span>
      )}
      <span className="texto-fila">
        <span className="nombre">{nombre}</span>
        {detalle && <span className="detalle">{detalle}</span>}
      </span>
      {valor != null && <span className="valor">{valor}</span>}
      {tilde && (
        <span className="tilde">
          <IconoTilde />
        </span>
      )}
      {ir && (
        <span className="ir">
          <IconoIr />
        </span>
      )}
    </Caja>
  );
}

/** Una fila con el interruptor de iOS. */
export function Interruptor({ nombre, detalle, icono, color, si, onCambio, disabled }) {
  return (
    <Fila
      icono={icono}
      color={color}
      nombre={nombre}
      detalle={detalle}
      valor={<span className={`interruptor ${si ? 'si' : ''}`} />}
      role="switch"
      aria-checked={si}
      onClick={() => onCambio(!si)}
      disabled={disabled}
    />
  );
}

/* ---------- avisos ---------- */

/** El cartel de arriba ("guardada", errores): aparece, se queda un momento y se va. */
export function Cartel({ tipo, texto, onFin }) {
  const [saliendo, setSaliendo] = useState(false);
  const fin = useRef(onFin);
  fin.current = onFin;
  useEffect(() => {
    const dura = tipo === 'mal' ? 4500 : 2600;
    const a = setTimeout(() => setSaliendo(true), dura);
    const b = setTimeout(() => fin.current(), dura + 260);
    return () => (clearTimeout(a), clearTimeout(b));
  }, [tipo]);
  return createPortal(
    <div className={`cartel ${tipo} ${saliendo ? 'saliendo' : ''}`} role="status" onClick={() => fin.current()}>
      <span className="sello" aria-hidden="true">
        {tipo === 'bien' ? <IconoTilde /> : '!'}
      </span>
      <span>{texto}</span>
    </div>,
    document.body
  );
}
