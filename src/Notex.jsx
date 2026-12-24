import { useState } from 'react';
import { grabadora } from './lib/grabadora.js';
import { duracion, fechaHora } from './lib/formato.js';
import { Alerta, Fila, Grupo, Hoja } from './ui.jsx';
import { IconoNota, IconoTelefono } from './Iconos.jsx';

/**
 * NoteX es opcional. Se conecta desde Ajustes, y mientras no esté conectado no
 * aparece en ningún otro lado: ni filtros, ni etiquetas, ni consultas.
 */

/** La hoja de Ajustes: conectar con la API key, o ver con qué cuenta está. */
export function HojaNotex({ cuenta, onCambio, avisar, onCerrar }) {
  const [key, setKey] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  async function conectar(e) {
    e.preventDefault();
    if (ocupado || !key.trim()) return;
    setOcupado(true);
    try {
      const r = await grabadora.notexConectar({ key });
      setKey('');
      avisar('bien', `NoteX conectado: ${r.cuenta}`);
      await onCambio();
    } catch (err) {
      avisar('mal', String(err.message || err));
    } finally {
      setOcupado(false);
    }
  }

  async function desconectar() {
    setSaliendo(false);
    try {
      await grabadora.notexDesconectar();
      await onCambio();
      avisar('bien', 'NoteX desconectado');
    } catch (err) {
      avisar('mal', String(err.message || err));
    }
  }

  return (
    <Hoja titulo="NoteX" onCerrar={onCerrar}>
      <div className="portada">
        <span className="cuadradito grande" style={{ background: 'var(--violeta)' }}>
          <IconoNota />
        </span>
        <h3>{cuenta ? 'Conectado' : 'Conectá NoteX'}</h3>
        <p>
          {cuenta
            ? 'Desde cada grabación podés subirla para que NoteX la transcriba y la resuma. Tus notas aparecen en Grabaciones.'
            : 'Es opcional. Transcribe y resume las grabaciones que vos elijas, y muestra tus notas junto a ellas.'}
        </p>
      </div>
      {cuenta ? (
        <>
          <Grupo>
            <Fila nombre="Cuenta" valor={cuenta.cuenta} />
          </Grupo>
          <Grupo pie="Las grabaciones quedan en el teléfono y las notas, en NoteX.">
            <Fila nombre="Desconectar" tono="peligro centrada" onClick={() => setSaliendo(true)} />
          </Grupo>
        </>
      ) : (
        <form onSubmit={conectar}>
          <input
            className="campo"
            type="password"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck="false"
            aria-label="API key de NoteX"
            placeholder="API key (ntx_live_…)"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <p className="pie-grupo">Se guarda solo en este teléfono.</p>
          <button className="boton lleno" disabled={ocupado || !key.trim()}>
            {ocupado ? 'Probando…' : 'Conectar'}
          </button>
        </form>
      )}
      {saliendo && (
        <Alerta
          titulo="¿Desconectar NoteX?"
          texto="Para volver a usarlo vas a tener que pegar la API key de nuevo."
          accion="Desconectar"
          peligro
          onSi={desconectar}
          onNo={() => setSaliendo(false)}
        />
      )}
    </Hoja>
  );
}

/** Dónde está una grabación: 'telefono', o 'ambos' si además NoteX ya la tiene. */
export const origenDe = (g) => (['listo', 'procesando'].includes(g.notex?.estado) ? 'ambos' : 'telefono');

const ORIGENES = { telefono: 'Teléfono', ambos: 'Teléfono y NoteX', notex: 'Solo en NoteX' };

/** El renglón que dice dónde está; si se está subiendo o falló, dice eso. */
export function Origen({ de, nx }) {
  const aviso = {
    preparando: ['subiendo', 'Preparando…'],
    subiendo: ['subiendo', `Subiendo ${Math.round((nx?.progreso || 0) * 100)}%`],
    procesando: ['ambos', 'NoteX procesando'],
    error: ['fallo', 'No se subió'],
  }[nx?.estado];
  const [clase, texto] = aviso || [de, ORIGENES[de]];
  return (
    <span className={`origen ${clase}`}>
      {de !== 'notex' && <IconoTelefono />}
      {clase !== 'telefono' && (
        <span className="nota">
          <IconoNota />
        </span>
      )}
      {texto}
    </span>
  );
}

/** En la ficha de una grabación: subirla, ver cómo va, abrirla en NoteX. */
export function GrupoNotex({ g, onCambio, avisar }) {
  const nx = g.notex;
  const [ocupado, setOcupado] = useState(false);
  const [preguntando, setPreguntando] = useState(false);

  async function subir() {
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
  async function abrir() {
    try {
      const r = await grabadora.notexAbrir({ id: g.id });
      // Sin compartir, NoteX abre en su lista: la recién subida queda arriba.
      if (r && !r.directo) avisar('bien', `En NoteX: «${nx.titulo || 'la nota'}», arriba de todo en tu lista`);
    } catch (e) {
      avisar('mal', String(e.message || e));
    }
  }

  const fila = { icono: <IconoNota />, color: 'violeta' };
  const preguntar = () => setPreguntando(true);
  let cuerpo;
  let pie = null;
  if (!nx) {
    cuerpo = <Fila {...fila} nombre="Subir a NoteX" detalle="La transcribe y la resume" ir onClick={preguntar} disabled={ocupado} />;
  } else if (nx.estado === 'preparando' || nx.estado === 'subiendo') {
    const pr = nx.estado === 'preparando' ? 0.03 : nx.progreso || 0;
    cuerpo = (
      <>
        <Fila {...fila} nombre={nx.estado === 'preparando' ? 'Preparando el audio…' : 'Subiendo a NoteX…'} valor={`${Math.round(pr * 100)}%`} />
        <div className="progreso">
          <div style={{ transform: `scaleX(${pr})` }} />
        </div>
      </>
    );
  } else if (nx.estado === 'procesando') {
    cuerpo = <Fila {...fila} nombre="NoteX la está procesando" detalle="Puede tardar unos minutos" valor={<span className="girando" />} />;
  } else if (nx.estado === 'listo') {
    cuerpo = <Fila {...fila} nombre="Abrir en NoteX" detalle={nx.titulo || 'Sin título todavía'} ir onClick={abrir} />;
    pie = 'El nombre se cambia desde NoteX, y acá se actualiza solo.';
  } else {
    cuerpo = (
      <Fila
        {...fila}
        nombre={nx.estado === 'borrada' ? 'Volver a subir' : 'Reintentar'}
        detalle={nx.estado === 'borrada' ? 'La nota ya no está en tu NoteX' : 'No se pudo subir a NoteX'}
        ir
        onClick={preguntar}
        disabled={ocupado}
      />
    );
    pie = nx.estado === 'error' ? nx.error : null;
  }

  return (
    <>
      <Grupo pie={pie}>{cuerpo}</Grupo>
      {/* Subir gasta minutos del plan de NoteX: siempre se pregunta antes. */}
      {preguntando && (
        <Alerta
          titulo="¿Subir a NoteX?"
          texto={`La del ${fechaHora(g.inicio)}, de ${duracion(g.duracionMs)}. Transcribirla descuenta de tu plan.`}
          accion="Subir"
          onSi={subir}
          onNo={() => setPreguntando(false)}
        />
      )}
    </>
  );
}

/** Una nota de NoteX que no se grabó con esta app: solo se puede abrir allá. */
export function HojaNota({ n, avisar, onCerrar }) {
  async function abrir() {
    try {
      const r = await grabadora.notexAbrirNota({ nota: n.nota });
      if (r && !r.directo) avisar('bien', `En NoteX: «${n.titulo || 'la nota'}»`);
    } catch (e) {
      avisar('mal', String(e.message || e));
    }
  }
  return (
    <Hoja titulo="Nota de NoteX" onCerrar={onCerrar}>
      <div className="portada">
        <span className="cuadradito grande" style={{ background: 'var(--violeta)' }}>
          <IconoNota />
        </span>
        <h3>{n.titulo || 'Sin título'}</h3>
        <p>
          {fechaHora(n.creada)}
          {n.duracionMs ? ` · ${duracion(n.duracionMs)}` : ''}
        </p>
        <Origen de="notex" />
      </div>
      <p className="pie-grupo centrado">No se grabó con esta app: el audio está en NoteX y solo se escucha ahí.</p>
      <button className="boton lleno" onClick={abrir}>
        Abrir en NoteX
      </button>
    </Hoja>
  );
}
