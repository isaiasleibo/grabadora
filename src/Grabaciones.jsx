import { memo, useEffect, useRef, useState } from 'react';
import { grabadora } from './lib/grabadora.js';
import { claveDia, duracion, fechaHora, hora, peso, reloj, tituloDia } from './lib/formato.js';
import { CuentaNotex, EtiquetaNotex, SeccionNotex } from './Notex.jsx';

const EVENTOS = {
  inicio: () => 'Empezó',
  retomada: (e) => `Retomó${e.detalle ? ` (${e.detalle})` : ''}`,
  cortada: () => 'Android cerró la grabación',
  apagado: () => 'Se apagó el teléfono',
  error: (e) => `Problema: ${e.detalle || 'desconocido'}`,
  fuente: (e) => `Cambió a ${e.detalle}`,
  entrada: (e) => `Entrada: ${e.detalle}`,
  pausa: () => 'La pausaste',
  reanudada: () => 'La reanudaste',
  fin: () => 'La detuviste',
};

const FILTROS = [
  { k: 'todas', t: 'Todas' },
  { k: 'telefono', t: 'Teléfono' },
  { k: 'notex', t: 'NoteX' },
];
const CLAVE_FILTRO = 'grabadora/filtro/v1';

export default function Grabaciones({ lista, onCambio, rep, control, abierta, setAbierta, avisar, notex, onNotex, notas }) {
  const [aBorrar, setABorrar] = useState(null);
  const [filtro, setFiltroEstado] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_FILTRO) || 'todas';
    } catch {
      return 'todas';
    }
  });
  const setFiltro = (f) => {
    setFiltroEstado(f);
    try {
      localStorage.setItem(CLAVE_FILTRO, f);
    } catch {
      /* se olvida al cerrar */
    }
  };

  if (!lista) return null;
  const { grabaciones, libreBytes } = lista;

  async function borrar(g) {
    setABorrar(null);
    try {
      if (rep.id === g.id) await control.cerrar();
      await grabadora.borrar({ id: g.id });
      setAbierta(null);
      avisar('bien', 'Grabación borrada');
    } catch (e) {
      avisar('mal', String(e.message || e));
    }
    onCambio();
  }

  // Por día, según cuándo empezó cada una (la lista ya viene de la más nueva a la más vieja).
  // Las del teléfono y las de NoteX que no salieron de acá (las propias ya
  // vienen sin repetir), juntas y por día, de la más nueva a la más vieja.
  const ajenas = notex?.conectada ? notas || [] : [];
  // En NoteX están también las que se subieron desde acá: en ese filtro van
  // todas (una sola vez cada una: las propias, como grabación del teléfono).
  const enNotex = (g) => ['listo', 'procesando'].includes(g.notex?.estado);
  const propiasEnNotex = grabaciones.filter(enNotex);
  const items = [
    ...(filtro === 'notex' ? propiasEnNotex : grabaciones).map((g) => ({ k: g.id, t: g.inicio, g })),
    ...(filtro !== 'telefono' ? ajenas.map((n) => ({ k: `nx-${n.nota}`, t: n.creada, n })) : []),
  ].sort((a, b) => b.t - a.t);
  const dias = [];
  for (const it of items) {
    const k = claveDia(it.t);
    if (dias.at(-1)?.k !== k) dias.push({ k, inicio: it.t, items: [] });
    dias.at(-1).items.push(it);
  }

  return (
    <>
      <CuentaNotex cuenta={notex} onCambio={onNotex} avisar={avisar} />
      {notex?.conectada && (
        <div className="filtro" role="tablist" aria-label="Qué mostrar">
          {FILTROS.map((f) => (
            <button key={f.k} role="tab" aria-selected={filtro === f.k} className={filtro === f.k ? 'activo' : ''} onClick={() => setFiltro(f.k)}>
              {f.t}
            </button>
          ))}
        </div>
      )}
      <div className="resumen-grabaciones">
        <span>
          {grabaciones.length} en el teléfono
          {notex?.conectada && ` · ${ajenas.length + propiasEnNotex.length} en NoteX`}
        </span>
        <span className="libre" title={`alcanza para ~${Math.floor(libreBytes / 16.1e6)} h de grabación`}>
          {peso(libreBytes)} libres
        </span>
      </div>

      {items.length === 0 ? (
        <section className="panel">
          <p className="vacio">{filtro === 'notex' ? 'No hay notas en NoteX.' : 'Todavía no hay grabaciones.'}</p>
        </section>
      ) : (
        dias.map((d) => {
          const t = tituloDia(d.inicio);
          const total = d.items.reduce((s, it) => s + (it.g ? it.g.duracionMs : it.n.duracionMs || 0), 0);
          return (
            <section className="panel grabaciones dia" key={d.k}>
              <div className="titulo-dia">
                <h2>{t.principal}</h2>
                <span className="fecha-dia">{t.secundario}</span>
                <span className="total-dia">{duracion(total)}</span>
              </div>
              <ul className="lista">
                {d.items.map((it) =>
                  it.g ? (
                    <Grabacion
                      key={it.k}
                      g={it.g}
                      abierta={abierta === it.g.id}
                      setAbierta={setAbierta}
                      rep={rep.id === it.g.id ? rep : null}
                      control={control}
                      setABorrar={setABorrar}
                      avisar={avisar}
                      conectada={!!notex?.conectada}
                      onCambio={onCambio}
                    />
                  ) : (
                    <NotaAjena
                      key={it.k}
                      k={it.k}
                      n={it.n}
                      abierta={abierta === it.k}
                      setAbierta={setAbierta}
                      avisar={avisar}
                    />
                  )
                )}
              </ul>
            </section>
          );
        })
      )}
      {aBorrar && <ModalBorrar g={aBorrar} onCancelar={() => setABorrar(null)} onBorrar={() => borrar(aBorrar)} />}
    </>
  );
}

// Las filas van con memo y reciben solo cosas estables: mientras algo suena,
// la posición cambia cuatro veces por segundo y sin esto se redibujaba la
// lista entera cada vez, no solo la grabación que suena.

/** Una nota de NoteX que no se grabó con esta app: se ve, y se abre en NoteX. */
const NotaAjena = memo(function NotaAjena({ k, n, abierta, setAbierta, avisar }) {
  const onAbrir = () => setAbierta((a) => (a === k ? null : k));
  async function abrir() {
    try {
      const r = await grabadora.notexAbrirNota({ nota: n.nota });
      if (r && !r.directo) avisar('bien', `En NoteX: «${n.titulo || 'la nota'}»`);
    } catch (e) {
      avisar('mal', String(e.message || e));
    }
  }
  return (
    <li className="ajena">
      <button className="fila" onClick={onAbrir} aria-expanded={abierta}>
        <span className="cuando">{hora(n.creada)}</span>
        <span className="nombre-notex">{n.titulo || 'Sin título'}</span>
        <span className="datos">
          {n.duracionMs ? duracion(n.duracionMs) : 'sin duración'} · <span className="etiqueta-notex">Solo en NoteX</span>
        </span>
      </button>
      {abierta && (
        <div className="abierta">
          <div className="seccion-notex">
            <span className="marca-notex">NoteX</span>
            <p className="nota-notex">
              No se grabó con esta app: el audio está solo en NoteX y desde acá no se puede reproducir (NoteX no lo deja
              bajar con la key).
            </p>
            <button className="boton" onClick={abrir}>
              Abrir en NoteX
            </button>
          </div>
        </div>
      )}
    </li>
  );
});

const Grabacion = memo(function Grabacion({ g, abierta, setAbierta, rep, control, setABorrar, avisar, conectada, onCambio }) {
  const onAbrir = () => setAbierta((a) => (a === g.id ? null : g.id));
  const onBorrar = () => setABorrar(g);
  const [detalle, setDetalle] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const cortes = g.eventos.filter((e) => e.tipo === 'retomada');
  const perdido = cortes.reduce((s, e) => s + (e.huecoMs || 0), 0);

  async function guardar() {
    setGuardando(true);
    try {
      const r = await grabadora.guardarEnMusica({ id: g.id });
      avisar('bien', `Guardada en ${r.ruta.replace(/\/[^/]+$/, '')}`);
    } catch (e) {
      avisar('mal', String(e.message || e));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <li id={`g-${g.id}`} className={g.enCurso ? 'en-curso' : ''}>
      <button className="fila" onClick={onAbrir} aria-expanded={abierta}>
        <span className="cuando">
          {hora(g.inicio)}
          {g.enCurso ? (
            <span className="vivo">en curso</span>
          ) : (
            g.fin && <span className="hasta"> – {claveDia(g.fin) === claveDia(g.inicio) ? hora(g.fin) : fechaHora(g.fin)}</span>
          )}
        </span>
        {g.notex?.estado === 'listo' && g.notex.titulo && <span className="nombre-notex">{g.notex.titulo}</span>}
        <span className="datos">
          {duracion(g.duracionMs)} · {peso(g.bytes)}
          {cortes.length > 0 && (
            <>
              {' · '}
              <span className="cortes">
                {cortes.length} {cortes.length === 1 ? 'corte' : 'cortes'}
              </span>
            </>
          )}
        </span>
        <EtiquetaNotex nx={g.notex} />
      </button>

      {abierta && (
        <div className="abierta">
          <Reproductor g={g} rep={rep} control={control} />

          <SeccionNotex g={g} conectada={conectada} onCambio={onCambio} avisar={avisar} />

          <div className="acciones">
            <button className="boton secundario" onClick={() => grabadora.compartir({ id: g.id }).catch(() => {})}>
              Compartir
            </button>
            <button className="boton secundario" onClick={guardar} disabled={guardando}>
              {guardando ? (
                <>
                  <span className="girando" aria-hidden="true" /> Guardando…
                </>
              ) : (
                'Guardar en Música'
              )}
            </button>
            {!g.enCurso && (
              <button className="boton secundario peligro-suave" onClick={onBorrar}>
                Borrar
              </button>
            )}
          </div>

          <button className="ver-detalle" onClick={() => setDetalle(!detalle)} aria-expanded={detalle}>
            {detalle ? 'Ocultar detalle' : 'Ver detalle'}
            <span className={`flecha ${detalle ? 'arriba' : ''}`} aria-hidden="true" />
          </button>

          {detalle && (
            <div className="detalle-grabacion">
              {cortes.length > 0 && (
                <p className="resumen-cortes">
                  {cortes.length} {cortes.length === 1 ? 'corte' : 'cortes'}, unos {duracion(perdido)} sin grabar en total.
                </p>
              )}
              <h3>Partes</h3>
              <ul className="partes">
                {g.partes.map((p, i) => (
                  <li key={p.nombre}>
                    <span>
                      Parte {i + 1} · {duracion(p.duracionMs)}
                    </span>
                    <button className="enlace" onClick={() => control.ir(g.id, p.desdeMs)}>
                      Escuchar desde acá
                    </button>
                  </li>
                ))}
              </ul>
              {g.eventos.length > 0 && (
                <>
                  <h3>Qué pasó</h3>
                  <ol className="eventos">
                    {g.eventos.map((e, i) => (
                      <li key={i} className={e.tipo}>
                        <time>{fechaHora(e.t)}</time>
                        <span>
                          {(EVENTOS[e.tipo] || (() => e.tipo))(e)}
                          {e.huecoMs > 0 && ` · ${duracion(e.huecoMs)} sin grabar`}
                        </span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
});

/** La grabación entera en una sola línea de tiempo (el nativo encadena las partes). */
function Reproductor({ g, rep, control }) {
  const [arrastre, setArrastre] = useState(null);
  const total = rep?.duracionMs || g.duracionMs;
  const pos = Math.min(arrastre ?? rep?.posicionMs ?? 0, total);
  const sonando = !!rep?.sonando;

  const saltar = (ms) => control.ir(g.id, Math.max(0, Math.min(total, pos + ms)), rep ? sonando : true);

  return (
    <div className="reproductor">
      <div className="controles">
        <button className="saltar" onClick={() => saltar(-15000)} aria-label="15 segundos atrás">
          <IconoSaltar atras />
        </button>
        <button className="play" onClick={() => control.alternar(g.id)} aria-label={sonando ? 'Pausa' : 'Reproducir'}>
          {sonando ? <IconoPausa /> : <IconoPlay />}
        </button>
        <button className="saltar" onClick={() => saltar(15000)} aria-label="15 segundos adelante">
          <IconoSaltar />
        </button>
      </div>
      <Barra
        total={total}
        pos={pos}
        onMover={setArrastre}
        onSoltar={(ms) => {
          setArrastre(null);
          control.ir(g.id, ms, rep ? sonando : true);
        }}
      />
      <div className="tiempos">
        <span>{reloj(pos)}</span>
        <span>{reloj(total)}</span>
      </div>
    </div>
  );
}

/**
 * La barra de posición, hecha a mano: el `<input type="range">` del WebView
 * de Android no siempre toma los arrastres. Tocar salta; arrastrar mueve y
 * salta al soltar.
 */
function Barra({ total, pos, onMover, onSoltar }) {
  const ref = useRef(null);
  const tomado = useRef(false);
  const ultimo = useRef(0);

  const msEn = (x) => {
    const r = ref.current.getBoundingClientRect();
    return Math.round(Math.max(0, Math.min(1, (x - r.left) / r.width)) * total);
  };
  const bajar = (e) => {
    tomado.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    ultimo.current = msEn(e.clientX);
    onMover(ultimo.current);
  };
  const mover = (e) => {
    if (!tomado.current) return;
    ultimo.current = msEn(e.clientX);
    onMover(ultimo.current);
  };
  const subir = () => {
    if (!tomado.current) return;
    tomado.current = false;
    onSoltar(ultimo.current);
  };
  const tecla = (e) => {
    const paso = e.key === 'ArrowRight' ? 15000 : e.key === 'ArrowLeft' ? -15000 : 0;
    if (paso) onSoltar(Math.max(0, Math.min(total, pos + paso)));
  };

  const avance = total ? (pos / total) * 100 : 0;
  return (
    <div
      ref={ref}
      className="barra"
      role="slider"
      tabIndex={0}
      aria-label="Posición"
      aria-valuemin={0}
      aria-valuemax={Math.round(total / 1000)}
      aria-valuenow={Math.round(pos / 1000)}
      aria-valuetext={reloj(pos)}
      onPointerDown={bajar}
      onPointerMove={mover}
      onPointerUp={subir}
      onPointerCancel={subir}
      onKeyDown={tecla}
    >
      <div className="pista">
        <div className="lleno" style={{ width: `${avance}%` }} />
      </div>
      <div className="perilla" style={{ left: `${avance}%` }} />
    </div>
  );
}

/** Borrar pregunta dos veces seguidas: no se puede deshacer. */
function ModalBorrar({ g, onCancelar, onBorrar }) {
  const [paso, setPaso] = useState(1);
  return (
    <div className="velo" onClick={onCancelar}>
      <div className="modal" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()} key={paso}>
        {paso === 1 ? (
          <>
            <h3>¿Borrar esta grabación?</h3>
            <p>
              La del {fechaHora(g.inicio)}, de {duracion(g.duracionMs)}. Se borra del teléfono.
            </p>
            <div className="botones-modal">
              <button className="boton secundario" onClick={onCancelar}>
                Cancelar
              </button>
              <button className="boton peligro" onClick={() => setPaso(2)}>
                Borrar
              </button>
            </div>
          </>
        ) : (
          <>
            <h3>¿Seguro?</h3>
            <p>No se puede deshacer. Si no la guardaste en Música ni la compartiste, se pierde para siempre.</p>
            {/* Al revés que en la primera: un doble toque apurado cae en "No". */}
            <div className="botones-modal">
              <button className="boton peligro" onClick={onBorrar}>
                Sí, borrar
              </button>
              <button className="boton secundario" onClick={onCancelar} autoFocus>
                No, dejarla
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** El cartel de abajo: aparece, se queda un momento y se va. */
export function Cartel({ tipo, texto, onFin }) {
  const [saliendo, setSaliendo] = useState(false);
  const fin = useRef(onFin);
  fin.current = onFin;
  useEffect(() => {
    const a = setTimeout(() => setSaliendo(true), 2600);
    const b = setTimeout(() => fin.current(), 2900);
    return () => (clearTimeout(a), clearTimeout(b));
  }, []);
  return (
    <div className={`cartel ${tipo} ${saliendo ? 'saliendo' : ''}`} role="status">
      <span className="sello" aria-hidden="true">
        {tipo === 'bien' ? (
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        ) : (
          '!'
        )}
      </span>
      {texto}
    </div>
  );
}

export const IconoPlay = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" />
  </svg>
);

export const IconoPausa = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
    <rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
  </svg>
);

/** La flecha circular con el 15 adentro; hacia atrás es la misma, espejada (el número no). */
const IconoSaltar = ({ atras }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <g transform={atras ? 'translate(24 0) scale(-1 1)' : undefined}>
      <path d="M12 4.5a7.5 7.5 0 1 0 7.5 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M11 1.8v5.4l4-2.7z" fill="currentColor" />
    </g>
    <text x="12" y="14.6" textAnchor="middle" fontSize="6.6" fontWeight="700" fill="currentColor">
      15
    </text>
  </svg>
);
