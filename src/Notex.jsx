import { useState } from 'react';
import { grabadora } from './lib/grabadora.js';
import { duracion, fechaHora } from './lib/formato.js';

/** Arriba de Grabaciones: conectar la cuenta de NoteX con la API key, o ver con cuál está. */
export function CuentaNotex({ cuenta, onCambio, avisar }) {
  const [key, setKey] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [abierta, setAbierta] = useState(false);

  async function conectar() {
    setOcupado(true);
    try {
      const r = await grabadora.notexConectar({ key });
      setKey('');
      avisar('bien', `NoteX conectado: ${r.cuenta}`);
      onCambio();
    } catch (e) {
      avisar('mal', String(e.message || e));
    } finally {
      setOcupado(false);
    }
  }

  if (!cuenta) return null;
  if (cuenta.conectada) {
    return (
      <div className="cuenta-notex">
        <span className="marca-notex">NoteX</span>
        <span className="quien">{cuenta.cuenta}</span>
        <button
          className="enlace"
          onClick={async () => {
            await grabadora.notexDesconectar();
            onCambio();
          }}
        >
          Desconectar
        </button>
      </div>
    );
  }
  return (
    <section className="panel notex-conectar">
      <button className="fila" onClick={() => setAbierta(!abierta)} aria-expanded={abierta}>
        <span className="marca-notex">NoteX</span>
        <span className="nombre">Conectar para subir grabaciones</span>
        <span className={`flecha ${abierta ? 'arriba' : ''}`} aria-hidden="true" />
      </button>
      {abierta && (
        <div className="detalle">
          <p>
            Pegá tu API key de NoteX (empieza con <code>ntx_live_</code>). Se guarda solo en este teléfono. Con ella la app
            puede subir grabaciones y leer los nombres de tus notas.
          </p>
          <input
            className="campo"
            type="password"
            autoComplete="off"
            placeholder="ntx_live_…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <div className="acciones">
            <button className="boton" onClick={conectar} disabled={ocupado || !key.trim()}>
              {ocupado ? 'Probando…' : 'Conectar'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** El estado en NoteX en la fila de la grabación (cerrada). */
export function EtiquetaNotex({ nx }) {
  if (!nx) return null;
  const t = {
    preparando: 'NoteX: preparando…',
    subiendo: `NoteX: subiendo ${Math.round((nx.progreso || 0) * 100)}%`,
    procesando: 'NoteX: procesando…',
    listo: 'En NoteX',
    error: 'NoteX: error',
    borrada: 'Ya no está en NoteX',
  }[nx.estado];
  return t ? <span className={`etiqueta-notex ${nx.estado}`}>{t}</span> : null;
}

/** Dentro de la grabación abierta: subir, ver cómo va, abrir en NoteX. */
export function SeccionNotex({ g, conectada, onCambio, avisar }) {
  const nx = g.notex;
  const [ocupado, setOcupado] = useState(false);
  const [preguntando, setPreguntando] = useState(false);

  // Subir gasta minutos del plan de NoteX: siempre se pregunta antes.
  const subir = () => setPreguntando(true);

  async function subirYa() {
    setPreguntando(false);
    setOcupado(true);
    try {
      await grabadora.notexSubir({ id: g.id });
      onCambio();
    } catch (e) {
      avisar('mal', String(e.message || e));
    } finally {
      setOcupado(false);
    }
  }
  const abrir = async () => {
    try {
      const r = await grabadora.notexAbrir({ id: g.id });
      // Sin compartir, NoteX abre en su lista: la recién subida queda arriba.
      if (r && !r.directo) avisar('bien', `En NoteX: «${nx.titulo || 'la nota'}», arriba de todo en tu lista`);
    } catch (e) {
      avisar('mal', String(e.message || e));
    }
  };

  let cuerpo;
  if (!nx) {
    cuerpo = g.enCurso ? (
      <p className="nota-notex">Se puede subir a NoteX cuando la grabación termine.</p>
    ) : !conectada ? (
      <p className="nota-notex">Conectá NoteX (arriba de todo) para poder subirla.</p>
    ) : (
      <button className="boton" onClick={subir} disabled={ocupado}>
        Subir a NoteX
      </button>
    );
  } else if (nx.estado === 'preparando' || nx.estado === 'subiendo') {
    const pr = Math.round((nx.progreso || 0) * 100);
    cuerpo = (
      <div className="progreso-notex">
        <span>{nx.estado === 'preparando' ? 'Preparando el audio…' : `Subiendo… ${pr}%`}</span>
        <div className="barra-progreso">
          <div style={{ width: `${nx.estado === 'preparando' ? 3 : pr}%` }} />
        </div>
      </div>
    );
  } else if (nx.estado === 'procesando') {
    cuerpo = (
      <p className="nota-notex">
        <span className="girando" aria-hidden="true" /> Subida. NoteX la está transcribiendo y resumiendo; puede tardar unos
        minutos.
      </p>
    );
  } else if (nx.estado === 'listo') {
    cuerpo = (
      <>
        <p className="titulo-notex">{nx.titulo || 'Sin título todavía'}</p>
        <div className="acciones">
          <button className="boton" onClick={abrir}>
            Abrir en NoteX
          </button>
        </div>
        <p className="nota-notex">
          El nombre se cambia desde NoteX (la API no deja editarlo desde otra app). Cuando lo cambies allá, acá se
          actualiza solo.
        </p>
      </>
    );
  } else if (nx.estado === 'borrada') {
    cuerpo = (
      <>
        <p className="nota-notex">La nota ya no está en tu NoteX.</p>
        <button className="boton secundario" onClick={subir} disabled={ocupado || !conectada}>
          Volver a subir
        </button>
      </>
    );
  } else {
    cuerpo = (
      <>
        <p className="nota-notex error-notex">{nx.error || 'No se pudo subir.'}</p>
        <button className="boton secundario" onClick={subir} disabled={ocupado || !conectada}>
          Reintentar
        </button>
      </>
    );
  }

  return (
    <div className="seccion-notex">
      <span className="marca-notex">NoteX</span>
      {cuerpo}
      {preguntando && <ConfirmarSubida g={g} onCancelar={() => setPreguntando(false)} onSubir={subirYa} />}
    </div>
  );
}

/** "¿Seguro?" antes de subir: un toque sin querer no gasta nada. */
function ConfirmarSubida({ g, onCancelar, onSubir }) {
  return (
    <div className="velo" onClick={onCancelar}>
      <div className="modal" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3>¿Subir a NoteX?</h3>
        <p>
          La del {fechaHora(g.inicio)}, de {duracion(g.duracionMs)}. NoteX la va a transcribir y resumir, y eso descuenta
          de tu plan.
        </p>
        <div className="botones-modal">
          <button className="boton secundario" onClick={onCancelar} autoFocus>
            Cancelar
          </button>
          <button className="boton" onClick={onSubir}>
            Sí, subir
          </button>
        </div>
      </div>
    </div>
  );
}
