import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as Telefono } from '@capacitor/app';
import { esNativo, grabadora } from './lib/grabadora.js';
import { hora, peso, reloj, tituloDia } from './lib/formato.js';
import { tacto } from './lib/tacto.js';
import { useReproductor } from './lib/reproductor.js';
import { usePull } from './lib/usePull.js';
import Ajustes from './Ajustes.jsx';
import HojaBlindaje, { colorBlindaje, itemsBlindaje, useManual } from './Blindaje.jsx';
import Ficha from './Ficha.jsx';
import Grabaciones from './Grabaciones.jsx';
import Grabar from './Grabar.jsx';
import { HojaNota, HojaNotex } from './Notex.jsx';
import { BARRAS } from './Onda.jsx';
import { Cartel, cerrarCapa } from './ui.jsx';
import { IconoCerrar, IconoEngranaje, IconoMic, IconoOnda, IconoPausa, IconoPlay } from './Iconos.jsx';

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
  { k: 'ajustes', titulo: 'Ajustes' },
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

  // Carteles ("guardada", errores), para toda la app.
  const [cartel, setCartel] = useState(null);
  const avisar = useCallback((tipo, texto) => {
    setCartel({ tipo, texto, n: Date.now() });
    tipo === 'bien' ? tacto.bien() : tacto.mal();
  }, []);

  // El reproductor y qué hoja está abierta viven acá: así lo que suena se ve
  // (y se para) desde cualquier pestaña.
  const [rep, control] = useReproductor((m) => avisar('mal', m));
  const [abierta, setAbierta] = useState(null); // el id de la grabación
  const [nota, setNota] = useState(null); // una nota que está solo en NoteX
  const [hoja, setHoja] = useState(null); // 'blindaje' | 'notex'
  const [estado, setEstado] = useState(null);
  const [protecciones, setProtecciones] = useState(null);
  const [lista, setLista] = useState(null);
  // La onda: las barras ya dibujadas y las muestras de volumen que esperan, y
  // de qué grabación son (por su inicio).
  const onda = useRef({ de: 0, barras: new Float32Array(BARRAS), cola: [] });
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
      if (e.activa && onda.current.de !== e.inicio) onda.current = { de: e.inicio, barras: new Float32Array(BARRAS), cola: [] };
      if (e.activa && e.niveles?.length) {
        const { cola } = onda.current;
        cola.push(...e.niveles);
        // Fuera de Grabar nadie las dibuja: se guardan las que entran en la onda.
        if (cola.length > 256) cola.splice(0, cola.length - 256);
      }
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

  // NoteX es opcional: `notex` es la cuenta, o null si no está conectado, y sin
  // cuenta no se consulta nada. Al entrar a Grabaciones se sincronizan los
  // nombres (lo que se cambió en NoteX aparece acá).
  const [notex, setNotex] = useState(null);
  const [notas, setNotas] = useState([]);
  const conNotex = !!notex;
  const leerNotex = useCallback(async () => {
    const c = await grabadora.notexCuenta().catch(() => null);
    if (!c) return;
    setNotex(c.conectada ? c : null);
    if (!c.conectada) setNotas([]);
  }, []);
  const leerNotas = useCallback(() => grabadora.notexNotas().then((r) => setNotas(r.notas || [])).catch(() => {}), []);
  const sincronizar = useCallback(async () => {
    await grabadora.notexSincronizar().catch(() => {});
    await Promise.all([leerLista(), leerNotas()]);
  }, [leerLista, leerNotas]);
  useEffect(() => {
    if (visible) leerNotex();
  }, [visible, leerNotex]);
  const sincronizada = useRef(0);
  useEffect(() => {
    if (!conNotex) {
      sincronizada.current = 0;
      return;
    }
    if (!visible || seccion !== 'grabaciones') return;
    leerNotas(); // lo de la última vez, al instante; después lo fresco
    // Ir y volver de pestaña no vuelve a pedirle todo a NoteX cada vez.
    if (Date.now() - sincronizada.current < 30000) return;
    sincronizada.current = Date.now();
    sincronizar();
  }, [conNotex, visible, seccion, leerNotas, sincronizar]);

  // Mientras algo se sube o NoteX lo procesa, la lista se refresca seguido.
  const enMovimiento =
    conNotex && !!lista?.grabaciones.some((g) => ['preparando', 'subiendo', 'procesando'].includes(g.notex?.estado));
  useEffect(() => {
    if (!visible || seccion !== 'grabaciones' || !enMovimiento) return;
    const t = setInterval(leerLista, 1500);
    return () => clearInterval(t);
  }, [visible, seccion, enMovimiento, leerLista]);

  // Al entrar a una sección, sus datos frescos.
  useEffect(() => {
    if (seccion === 'grabaciones') leerLista();
    if (seccion === 'ajustes') {
      leerLista();
      leerProtecciones();
    }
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
        setError('Sin el permiso del micrófono no se puede grabar. Dalo desde Ajustes, en Blindaje.');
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

  async function ponerAviso(cual, si) {
    try {
      setEstado(await grabadora.ponerAviso({ cual, si }));
      tacto.toque();
    } catch (e) {
      avisar('mal', String(e.message || e));
    }
  }

  async function detener() {
    setOcupado(true);
    try {
      await grabadora.detener();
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

  // La intro se va cuando ya está la pantalla de verdad atrás.
  const cargada = estado != null && lista != null;
  useEffect(() => {
    if (cargada) requestAnimationFrame(() => requestAnimationFrame(() => window.__introSalir?.()));
  }, [cargada]);

  // El botón atrás de Android: cierra lo que esté abierto, si no vuelve a
  // Grabar, y desde ahí sale (sin cerrar la app).
  const aDonde = useRef(seccion);
  aDonde.current = seccion;
  useEffect(() => {
    if (!esNativo) return;
    const oyente = Telefono.addListener('backButton', () => {
      if (cerrarCapa()) return;
      if (aDonde.current !== 'grabar') irA('grabar');
      else Telefono.minimizeApp();
    });
    return () => void oyente.then((o) => o.remove());
  }, [irA]);

  // El título grande se va con el scroll y aparece el chico arriba, como en iOS.
  const raiz = useRef(null);
  useEffect(() => {
    const f = () => raiz.current?.classList.toggle('scrolleada', window.scrollY > 38);
    f();
    window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, []);

  // Tirar para abajo: recarga lo de la pestaña que se está viendo.
  const contenido = useRef(null);
  const pull = usePull(contenido, () => {
    if (seccion === 'grabaciones') return conNotex ? sincronizar() : leerLista();
    if (seccion === 'ajustes') return Promise.all([leerProtecciones(), leerLista(), leerNotex()]);
    return Promise.all([leerEstado(), leerEntradas(), leerProtecciones()]);
  });

  // Grabaciones, una vez abierta, queda armada (escondida) al cambiar de pestaña.
  const [vioGrabaciones, setVioGrabaciones] = useState(seccion === 'grabaciones');
  useEffect(() => {
    if (seccion === 'grabaciones') setVioGrabaciones(true);
  }, [seccion]);

  const ficha = abierta && lista?.grabaciones.find((x) => x.id === abierta);
  // La grabación en curso, para su reloj en la lista y en la ficha. El mismo
  // objeto mientras nada cambie: las filas van con memo.
  const { inicio, pausadoMs, pausaDesde } = estado || {};
  const pausada = !!estado?.pausada;
  const vivo = useMemo(
    () => (activa ? { inicio, pausadoMs, pausaDesde: pausada ? pausaDesde : 0 } : null),
    [activa, inicio, pausadoMs, pausada, pausaDesde]
  );
  const conSonando = !!rep.id && !ficha;
  const { titulo } = SECCIONES.find((x) => x.k === seccion);
  const cuantas = lista?.grabaciones.length;

  return (
    <div className={`app ${conSonando ? 'con-sonando' : ''}`} ref={raiz}>
      <div className="barra-arriba" aria-hidden="true">
        <span>{titulo}</span>
      </div>

      <div className="pull" aria-hidden="true" ref={pull.cajaRef}>
        <svg className={`aro${pull.cargando ? ' gira' : ''}`} ref={pull.aroRef} style={pull.cargando ? undefined : { opacity: 0 }} viewBox="0 0 28 28">
          <circle className="pista" cx="14" cy="14" r="11" />
          <circle className="arco" cx="14" cy="14" r="11" pathLength="100" />
        </svg>
      </div>

      <main ref={contenido}>
        <header className="cabecera">
          <h1>{titulo}</h1>
          {seccion === 'grabaciones' && cuantas > 0 && (
            <p>
              {cuantas === 1 ? '1 grabación' : `${cuantas} grabaciones`} · {peso(lista.libreBytes)} libres
            </p>
          )}
        </header>

        {seccion === 'grabar' && (
          <div className="vista">
            <Grabar
              estado={estado}
              onda={onda}
              entradas={entradas}
              onElegir={elegirEntrada}
              onGrabar={grabar}
              onPausar={pausar}
              onDetener={detener}
              ocupado={ocupado}
              error={error}
              faltanClave={faltanClave}
              onBlindaje={() => setHoja('blindaje')}
            />
          </div>
        )}
        {(seccion === 'grabaciones' || vioGrabaciones) && (
          <div className="vista" hidden={seccion !== 'grabaciones'}>
            <Grabaciones
              lista={lista}
              rep={rep}
              control={control}
              vivo={vivo}
              conNotex={conNotex}
              notas={notas}
              onAbrir={setAbierta}
              onAbrirNota={setNota}
            />
          </div>
        )}
        {seccion === 'ajustes' && (
          <div className="vista">
            <Ajustes
              estado={estado}
              protecciones={protecciones}
              onAviso={ponerAviso}
              onAvisoGrabando={() => grabadora.abrir({ cual: protecciones.avisos ? 'avisoGrabando' : 'avisos' }).catch((e) => avisar('mal', String(e.message || e)))}
              lista={lista}
              notex={notex}
              total={items.length}
              faltan={faltan}
              faltanClave={faltanClave}
              onAbrir={setHoja}
            />
          </div>
        )}
      </main>

      <div className="fundido" aria-hidden="true" />
      {conSonando && (
        <Sonando rep={rep} g={lista?.grabaciones.find((x) => x.id === rep.id)} conNotex={conNotex} control={control} onAbrir={setAbierta} />
      )}
      <Navegacion seccion={seccion} irA={irA} grabando={activa} pausada={!!estado?.pausada} faltan={faltan} faltanClave={faltanClave} />

      {ficha && (
        <Ficha
          key={ficha.id}
          g={ficha}
          rep={rep}
          control={control}
          vivo={vivo}
          conNotex={conNotex}
          onCambio={leerLista}
          avisar={avisar}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {nota && <HojaNota n={nota} avisar={avisar} onCerrar={() => setNota(null)} />}
      {hoja === 'blindaje' && (
        <HojaBlindaje protecciones={protecciones} manual={manual} marcar={marcar} onCambio={leerProtecciones} onCerrar={() => setHoja(null)} />
      )}
      {hoja === 'notex' && <HojaNotex cuenta={notex} onCambio={leerNotex} avisar={avisar} onCerrar={() => setHoja(null)} />}
      {cartel && <Cartel key={cartel.n} {...cartel} onFin={() => setCartel(null)} />}
    </div>
  );
}

/**
 * Lo que está sonando, encima de la barra de abajo, como en Música. Tocarlo
 * abre la grabación; la X lo cierra.
 */
function Sonando({ rep, g, conNotex, control, onAbrir }) {
  if (!g) return null;
  const avance = rep.duracionMs ? rep.posicionMs / rep.duracionMs : 0;
  return (
    <div className="sonando" role="region" aria-label="Reproduciendo">
      <button className="play-fila" onClick={() => control.alternar(g)} aria-label={rep.sonando ? 'Pausa' : 'Reproducir'}>
        {rep.sonando ? <IconoPausa /> : <IconoPlay />}
      </button>
      <button className="cual" onClick={() => onAbrir(g.id)}>
        <span className="nombre">{(conNotex && g.notex?.titulo) || `${tituloDia(g.inicio).principal}, ${hora(g.inicio)}`}</span>
        <span className="detalle">
          {reloj(rep.posicionMs)} de {reloj(rep.duracionMs)}
        </span>
      </button>
      <button className="cerrar" onClick={control.cerrar} aria-label="Cerrar reproducción">
        <IconoCerrar />
      </button>
      <div className="avance">
        <div style={{ transform: `scaleX(${avance})` }} />
      </div>
    </div>
  );
}

/** La barra de abajo, flotando. Ajustes lleva un globito si falta alguna protección. */
const Navegacion = memo(function Navegacion({ seccion, irA, grabando, pausada, faltan, faltanClave }) {
  const iconos = { grabar: <IconoMic />, grabaciones: <IconoOnda />, ajustes: <IconoEngranaje /> };
  return (
    <nav className="navegacion" aria-label="Secciones" style={{ '--en': SECCIONES.findIndex((x) => x.k === seccion) }}>
      <span className="pastilla" aria-hidden="true" />
      {SECCIONES.map(({ k, titulo }) => (
        <button key={k} className={seccion === k ? 'activa' : ''} onClick={() => irA(k)} aria-current={seccion === k ? 'page' : undefined}>
          <span className="icono">
            {iconos[k]}
            {k === 'grabar' && grabando && (
              <span className={`punto-vivo ${pausada ? 'en-pausa' : ''}`} role="img" aria-label={pausada ? 'en pausa' : 'grabando'} />
            )}
            {k === 'ajustes' && faltan > 0 && (
              <span className={`globo ${colorBlindaje(faltan, faltanClave)}`} aria-label={`faltan ${faltan} protecciones`}>
                {faltan}
              </span>
            )}
          </span>
          {titulo}
        </button>
      ))}
    </nav>
  );
});
