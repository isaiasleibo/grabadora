import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { grabadora } from './lib/grabadora.js';
import { reloj } from './lib/formato.js';
import { tacto } from './lib/tacto.js';
import Blindaje, { itemsBlindaje, useManual } from './Blindaje.jsx';
import Grabaciones, { Cartel, IconoPausa, IconoPlay } from './Grabaciones.jsx';
import { useReproductor } from './lib/reproductor.js';
import { usePull } from './lib/usePull.js';
import { diaMes, hora, tituloDia } from './lib/formato.js';
import { EntradaEnVivo, PanelEntradas } from './Entradas.jsx';
import Onda from './Onda.jsx';


/** Cada cuánto preguntarle al nativo: rápido mientras graba y se ve, tranquilo si no. */
function useVisible() {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const f = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  return visible;
}

const SECCIONES = [
  { k: 'grabar', titulo: 'Grabar' },
  { k: 'grabaciones', titulo: 'Grabaciones' },
  { k: 'blindaje', titulo: 'Blindaje' },
];
const CLAVE_SECCION = 'grabadora/seccion/v1';

function useSeccion() {
  const [s, setS] = useState(() => {
    try {
      const v = localStorage.getItem(CLAVE_SECCION);
      return SECCIONES.some((x) => x.k === v) ? v : 'grabar';
    } catch {
      return 'grabar';
    }
  });
  const cambiar = useCallback((k) => {
    setS(k);
    window.scrollTo(0, 0);
    try {
      localStorage.setItem(CLAVE_SECCION, k);
    } catch {
      /* se olvida al cerrar */
    }
  }, []);
  return [s, cambiar];
}

export default function App() {
  const visible = useVisible();
  const [seccion, irA] = useSeccion();
  const [manual, marcar] = useManual();

  // Carteles de abajo ("guardada", errores), para toda la app.
  const [cartel, setCartel] = useState(null);
  const avisar = useCallback((tipo, texto) => {
    setCartel({ tipo, texto, n: Date.now() });
    tipo === 'bien' ? tacto.bien() : tacto.mal();
  }, []);

  // El reproductor y qué grabación está abierta viven acá: así lo que suena
  // se ve (y se para) desde cualquier pestaña.
  const [rep, control] = useReproductor((m) => avisar('mal', m));
  const [abierta, setAbierta] = useState(null);
  const [estado, setEstado] = useState(null);
  const [protecciones, setProtecciones] = useState(null);
  const [lista, setLista] = useState(null);
  // Las muestras de volumen que trae cada consulta, en fila para la onda.
  const cola = useRef([]);
  const seq = useRef(-1);
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  // Mientras graba se pregunta cada 150 ms, pero casi siempre solo cambian el
  // volumen y las muestras (que van a la onda, sin pasar por React). La
  // pantalla se vuelve a dibujar solo si cambió algo que se muestra.
  const visto = useRef('');
  const leerEstado = useCallback(async () => {
    try {
      const e = await grabadora.estado({ desde: seq.current });
      const { niveles, nivelSeq, nivel, mudoMs, ...lo } = e; // eslint-disable-line no-unused-vars
      const k = JSON.stringify(lo);
      if (k !== visto.current) {
        visto.current = k;
        setEstado(e);
      }
      if (e.nivelSeq != null) seq.current = e.nivelSeq;
      if (e.activa && !e.pausada && e.niveles?.length) cola.current.push(...e.niveles);
    } catch (e) {
      setError(String(e.message || e));
    }
  }, []);

  const leerProtecciones = useCallback(() => grabadora.protecciones().then(setProtecciones).catch(() => {}), []);
  // Si la lista vino igual que antes, se deja la misma: así las filas (con
  // memo) no se vuelven a dibujar cada vez que se refresca.
  const listaVista = useRef('');
  const leerLista = useCallback(
    () =>
      grabadora
        .lista()
        .then((l) => {
          const k = JSON.stringify(l);
          if (k === listaVista.current) return;
          listaVista.current = k;
          setLista(l);
        })
        .catch(() => {}),
    []
  );

  // Al volver a la app (por ejemplo, de una pantalla de ajustes) se relee todo.
  useEffect(() => {
    if (!visible) return;
    leerEstado();
    leerProtecciones();
    leerLista();
  }, [visible, leerEstado, leerProtecciones, leerLista]);

  // NoteX: la cuenta conectada, y al entrar a Grabaciones se sincronizan los
  // nombres (lo que se cambió en NoteX aparece acá).
  const [notex, setNotex] = useState(null);
  const [notas, setNotas] = useState([]);
  const leerNotex = useCallback(() => grabadora.notexCuenta().then(setNotex).catch(() => {}), []);
  const leerNotas = useCallback(() => grabadora.notexNotas().then((r) => setNotas(r.notas || [])).catch(() => {}), []);
  const sincronizar = useCallback(async () => {
    await grabadora.notexSincronizar().catch(() => {});
    await Promise.all([leerLista(), leerNotas()]);
  }, [leerLista, leerNotas]);
  const sincronizada = useRef(0);
  useEffect(() => {
    if (!visible || seccion !== 'grabaciones') return;
    leerNotex();
    leerNotas(); // lo de la última vez, al instante; después lo fresco
    // Ir y volver de pestaña no vuelve a pedirle todo a NoteX cada vez.
    if (Date.now() - sincronizada.current < 30000) return;
    sincronizada.current = Date.now();
    sincronizar();
  }, [visible, seccion, leerNotex, leerNotas, sincronizar]);

  // Mientras algo se sube o NoteX lo procesa, la lista se refresca seguido.
  const enMovimiento = !!lista?.grabaciones.some((g) => ['preparando', 'subiendo', 'procesando'].includes(g.notex?.estado));
  useEffect(() => {
    if (!visible || seccion !== 'grabaciones' || !enMovimiento) return;
    const t = setInterval(leerLista, 1500);
    return () => clearInterval(t);
  }, [visible, seccion, enMovimiento, leerLista]);

  // Al entrar a una sección, sus datos frescos.
  useEffect(() => {
    if (seccion === 'grabaciones') leerLista();
    if (seccion === 'blindaje') leerProtecciones();
  }, [seccion, leerLista, leerProtecciones]);

  const activa = !!estado?.activa;

  // Las entradas de audio: se miran cada pocos segundos mientras se ve Grabar,
  // así aparece al toque lo que se conecta o desconecta.
  const [entradas, setEntradas] = useState(null);
  const leerEntradas = useCallback(() => grabadora.entradas().then(setEntradas).catch(() => {}), []);
  useEffect(() => {
    if (!visible || seccion !== 'grabar') return;
    leerEntradas();
    const t = setInterval(leerEntradas, 3000);
    return () => clearInterval(t);
  }, [visible, seccion, leerEntradas]);

  // Siempre una elegida: si no hay (o la guardada no está conectada) y no se
  // está grabando, queda la predeterminada del teléfono.
  useEffect(() => {
    if (!estado || activa || !entradas?.predeterminada) return;
    if (!entradas.entradas.some((e) => e.clave === estado.elegida)) elegirEntrada(entradas.predeterminada);
  }, [estado?.elegida, activa, entradas]); // eslint-disable-line react-hooks/exhaustive-deps

  async function elegirEntrada(clave) {
    try {
      setEstado(await grabadora.elegirEntrada({ clave }));
    } catch (e) {
      setError(String(e.message || e));
    }
  }
  useEffect(() => {
    if (!visible) return;
    const t = setInterval(leerEstado, activa ? 150 : 3000);
    return () => clearInterval(t);
  }, [visible, activa, leerEstado]);

  // Mientras graba, la lista se refresca de a ratos (el tamaño de la grabación en curso).
  useEffect(() => {
    if (!visible || !activa) return;
    const t = setInterval(leerLista, 15000);
    return () => clearInterval(t);
  }, [visible, activa, leerLista]);

  async function grabar() {
    setError(null);
    setOcupado(true);
    try {
      const p = await grabadora.requestPermissions();
      if (!p.microfono) {
        setError('Sin el permiso del micrófono no se puede grabar. Dalo desde Blindaje, abajo.');
        return;
      }
      await grabadora.iniciar();
      await leerEstado();
      leerLista();
      leerProtecciones();
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setOcupado(false);
    }
  }

  // Pausar y reanudar: solo desde acá (la notificación no tiene botones).
  async function pausar(enPausa) {
    setOcupado(true);
    try {
      setEstado(await (enPausa ? grabadora.pausar() : grabadora.reanudar()));
      tacto.toque();
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setOcupado(false);
    }
  }

  async function detener() {
    setOcupado(true);
    try {
      await grabadora.detener();
      cola.current.length = 0;
      await leerEstado();
      leerLista();
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setOcupado(false);
    }
  }

  const items = itemsBlindaje(protecciones, manual);
  const faltan = items.filter((i) => !i.ok).length;
  const faltanClave = items.filter((i) => i.clave && !i.ok).length;

  // Tirar para abajo: recarga lo de la pestaña que se está viendo.
  const contenido = useRef(null);
  const pull = usePull(contenido, () => {
    if (seccion === 'grabaciones') return Promise.all([leerNotex(), sincronizar()]);
    if (seccion === 'blindaje') return leerProtecciones();
    return Promise.all([leerEstado(), leerEntradas(), leerProtecciones()]);
  });

  // Grabaciones, una vez abierta, queda armada (escondida) al cambiar de pestaña.
  const [vioGrabaciones, setVioGrabaciones] = useState(seccion === 'grabaciones');
  useEffect(() => {
    if (seccion === 'grabaciones') setVioGrabaciones(true);
  }, [seccion]);

  const alCambiarNotex = useCallback(() => {
    leerNotex();
    sincronizar();
  }, [leerNotex, sincronizar]);

  const conSonando = !!rep.id && !(seccion === 'grabaciones' && abierta === rep.id);

  return (
    <div className={`app ${conSonando ? 'con-sonando' : ''}`}>
      <header className="cabecera">
        <h1>{SECCIONES.find((x) => x.k === seccion).titulo}</h1>
      </header>

      <div className="pull" aria-hidden="true" ref={pull.cajaRef}>
        <svg className={`aro${pull.cargando ? ' gira' : ''}`} ref={pull.aroRef} style={pull.cargando ? undefined : { opacity: 0 }} viewBox="0 0 28 28">
          <circle className="pista" cx="14" cy="14" r="11" />
          <circle className="arco" cx="14" cy="14" r="11" pathLength="100" />
        </svg>
      </div>

      <main className="seccion" ref={contenido}>
        {seccion === 'grabar' && (
          <div className="vista">
            <section className={`panel principal ${activa ? 'en-vivo' : ''}`}>
              {estado == null ? (
                <div className="cargando" />
              ) : activa ? (
                <Grabando estado={estado} cola={cola} onPausar={pausar} onDetener={detener} ocupado={ocupado}>
                  <EntradaEnVivo info={entradas} estado={estado} onElegir={elegirEntrada} />
                </Grabando>
              ) : (
                <Quieta onGrabar={grabar} ocupado={ocupado} />
              )}
              {error && <p className="error">{error}</p>}
              {!activa && faltanClave > 0 && (
                <button className="aviso-blindaje" onClick={() => irA('blindaje')}>
                  Faltan protecciones clave: la grabación podría cortarse. Revisalas en Blindaje →
                </button>
              )}
            </section>
            {estado && !activa && <PanelEntradas info={entradas} estado={estado} onElegir={elegirEntrada} />}
          </div>
        )}
        {(seccion === 'grabaciones' || vioGrabaciones) && (
          <div className="vista" hidden={seccion !== 'grabaciones'}>
            <Grabaciones
              lista={lista}
              onCambio={leerLista}
              rep={rep}
              control={control}
              abierta={abierta}
              setAbierta={setAbierta}
              avisar={avisar}
              notex={notex}
              notas={notas}
              onNotex={alCambiarNotex}
            />
          </div>
        )}
        {seccion === 'blindaje' && (
          <div className="vista">
            <Blindaje protecciones={protecciones} manual={manual} marcar={marcar} onCambio={leerProtecciones} />
          </div>
        )}
      </main>

      {conSonando && (
        <Sonando
          rep={rep}
          g={lista?.grabaciones.find((x) => x.id === rep.id)}
          control={control}
          onIr={() => {
            irA('grabaciones');
            setAbierta(rep.id);
            setTimeout(() => document.getElementById(`g-${rep.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
          }}
        />
      )}
      {cartel && <Cartel key={cartel.n} {...cartel} onFin={() => setCartel(null)} />}

      <Navegacion seccion={seccion} irA={irA} grabando={activa} pausada={!!estado?.pausada} faltan={faltan} faltanClave={faltanClave} />
    </div>
  );
}

/**
 * La barrita de "sonando" encima de la navegación: aparece cuando hay algo
 * reproduciéndose (o en pausa) y no está a la vista. Tocarla lleva a la
 * grabación; la X la cierra.
 */
function Sonando({ rep, g, control, onIr }) {
  const t = g ? tituloDia(g.inicio) : null;
  const avance = rep.duracionMs ? (rep.posicionMs / rep.duracionMs) * 100 : 0;
  return (
    <div className="sonando" role="region" aria-label="Reproduciendo">
      <div className="avance-sonando" style={{ width: `${avance}%` }} />
      <button className="play-chico" onClick={() => control.alternar(rep.id)} aria-label={rep.sonando ? 'Pausa' : 'Reproducir'}>
        {rep.sonando ? <IconoPausa /> : <IconoPlay />}
      </button>
      <button className="cual-sonando" onClick={onIr}>
        <span className="titulo-sonando">
          {g?.notex?.titulo || (t ? `${t.principal} · ${hora(g.inicio)}` : 'Grabación')}
        </span>
        <span className="tiempo-sonando">
          {reloj(rep.posicionMs)} / {reloj(rep.duracionMs)}
        </span>
      </button>
      <button className="cerrar-sonando" onClick={() => control.cerrar()} aria-label="Cerrar reproducción">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}

/**
 * La barra de abajo. Blindaje va en otro color: verde si está todo, ámbar si
 * falta algo, rojo si falta algo clave, con la cantidad en un globito.
 */
const Navegacion = memo(function Navegacion({ seccion, irA, grabando, pausada, faltan, faltanClave }) {
  const tonoBlindaje = faltanClave ? 'rojo' : faltan ? 'ambar' : 'verde';
  return (
    <nav className="navegacion" aria-label="Secciones">
      <button className={seccion === 'grabar' ? 'activa' : ''} onClick={() => irA('grabar')} aria-current={seccion === 'grabar'}>
        <span className="icono">
          <IconoMic />
          {grabando && <span className={`punto-vivo ${pausada ? 'en-pausa' : ''}`} aria-label={pausada ? 'en pausa' : 'grabando'} />}
        </span>
        Grabar
      </button>
      <button
        className={seccion === 'grabaciones' ? 'activa' : ''}
        onClick={() => irA('grabaciones')}
        aria-current={seccion === 'grabaciones'}
      >
        <span className="icono">
          <IconoLista />
        </span>
        Grabaciones
      </button>
      <button
        className={`blindaje ${tonoBlindaje} ${seccion === 'blindaje' ? 'activa' : ''}`}
        onClick={() => irA('blindaje')}
        aria-current={seccion === 'blindaje'}
      >
        <span className="icono">
          <IconoEscudo ok={!faltan} />
          {faltan > 0 && (
            <span className="globo" aria-label={`faltan ${faltan}`}>
              {faltan}
            </span>
          )}
        </span>
        {faltan ? `${faltan === 1 ? 'Falta' : 'Faltan'} ${faltan}` : 'Blindaje'}
      </button>
    </nav>
  );
});

const IconoMic = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11.5" rx="3" fill="currentColor" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const IconoLista = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
    <path d="M4 7v10M8 4v16M12 8v8M16 5v14M20 9v6" />
  </svg>
);

const IconoEscudo = ({ ok }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M12 2.8l7.5 3v5.6c0 4.6-3.1 8.4-7.5 9.8-4.4-1.4-7.5-5.2-7.5-9.8V5.8z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
    {ok ? (
      <path d="M8.5 12.2l2.4 2.4 4.6-4.8" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    ) : (
      <path d="M12 7.8v5M12 15.8v.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    )}
  </svg>
);

function Quieta({ onGrabar, ocupado }) {
  return (
    <div className="quieta">
      <button className="boton-grabar" onClick={onGrabar} disabled={ocupado} aria-label="Grabar">
        <span className="aro" aria-hidden="true" />
        <span className="disco" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="9" y="3" width="6" height="11.5" rx="3" fill="currentColor" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
      </button>
      <div className="rotulo-grabar">{ocupado ? 'Arrancando…' : 'Tocá para grabar'}</div>
      <p className="leyenda">
        Sigue aunque cierres la app, se apague la pantalla o reinicies el teléfono. Solo se detiene cuando la parás
        acá.
      </p>
    </div>
  );
}

/**
 * El reloj de la grabación: cuenta lo grabado (las pausas no suman) y se
 * redibuja solo él, una vez por segundo. En pausa queda quieto.
 */
function Reloj({ inicio, pausadoMs = 0, pausaDesde = 0 }) {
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
  return <div className={`reloj ${pausaDesde ? 'quieto' : ''}`}>{reloj((pausaDesde || Date.now()) - base)}</div>;
}

function Grabando({ estado, cola, onPausar, onDetener, ocupado, children }) {
  const pausada = !!estado.pausada;
  const problema = estado.problema || (!estado.grabando ? 'Retomando la grabación…' : null);
  return (
    <div className={`grabando ${pausada ? 'en-pausa' : ''}`}>
      <div className="rotulo">
        <span className={`luz ${pausada ? 'pausa' : estado.grabando ? '' : 'apagada'}`} />
        {pausada ? 'En pausa' : estado.grabando ? 'Grabando' : 'Retomando'}
      </div>
      <Reloj inicio={estado.inicio} pausadoMs={estado.pausadoMs} pausaDesde={pausada ? estado.pausaDesde : 0} />
      <div className="desde">
        desde el {diaMes(estado.inicio)} a las {hora(estado.inicio)}
      </div>
      <Onda cola={cola} />
      {problema && <p className="aviso">{problema}</p>}
      {children}
      <button className={`boton-pausa ${pausada ? 'reanudar' : ''}`} onClick={() => onPausar(!pausada)} disabled={ocupado}>
        {pausada ? <IconoPlay /> : <IconoPausa />}
        {pausada ? 'Reanudar' : 'Pausar'}
      </button>
      <BotonMantener onListo={onDetener} disabled={ocupado} />
    </div>
  );
}

/** Detener pide mantener apretado 2 segundos: un toque sin querer no la corta. */
function BotonMantener({ onListo, disabled }) {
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
    <button
      className={`boton-detener ${apretando ? 'apretando' : ''}`}
      onPointerDown={apretar}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onContextMenu={(e) => e.preventDefault()}
      disabled={disabled}
    >
      <span className="relleno" />
      <span className="texto">{apretando ? 'Seguí apretando…' : 'Mantené apretado para detener'}</span>
    </button>
  );
}
