import { useRef, useState } from 'react';
import { grabadora } from './lib/grabadora.js';
import { claveDia, diaMes, duracion, fechaHora, hora, peso, reloj, tituloDia } from './lib/formato.js';
import { tacto } from './lib/tacto.js';
import { Reloj } from './Grabar.jsx';
import { GrupoNotex, Origen, origenDe } from './Notex.jsx';
import { Alerta, Fila, Grupo, Hoja } from './ui.jsx';
import { IconoCompartir, IconoInfo, IconoMusica, IconoPausa, IconoPlay, IconoSaltar, IconoTacho } from './Iconos.jsx';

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

/**
 * El tiempo sin grabar: las pausas (las hacés vos) y los cortes (no). Sale de los
 * eventos. Un corte adentro de una pausa no suma: ese rato ya no se grababa.
 */
export function huecosDe(g) {
  const r = { pausas: 0, enPausa: 0, enCortes: 0, eventos: [] };
  let desde = 0;
  for (const e of g.eventos) {
    let falta = 0;
    if (e.tipo === 'pausa') {
      desde = e.t;
      r.pausas++;
    } else if (desde && (e.tipo === 'reanudada' || e.tipo === 'fin')) {
      falta = Math.max(0, e.t - desde);
      r.enPausa += falta;
      desde = 0;
    } else if (!desde && e.huecoMs > 0) {
      falta = e.huecoMs;
      r.enCortes += falta;
    }
    r.eventos.push({ ...e, falta });
  }
  if (desde) r.enPausa += Math.max(0, (g.enCurso ? Date.now() : g.fin || desde) - desde);
  return r;
}

export const cortesDe = (g) => g.eventos.filter((e) => e.tipo === 'retomada');
export const enCortes = (n) => `${n} ${n === 1 ? 'corte' : 'cortes'}`;

/** "16:17 – 19:29", o con la fecha si terminó otro día. */
export function horario(g) {
  if (!g.fin) return hora(g.inicio);
  return `${hora(g.inicio)} – ${claveDia(g.fin) === claveDia(g.inicio) ? hora(g.fin) : fechaHora(g.fin)}`;
}

/** Una grabación abierta: el reproductor, qué hacer con ella y, en otro paso, sus detalles. */
export default function Ficha({ g, rep, control, vivo, conNotex, onCambio, avisar, onCerrar }) {
  const [paso, setPaso] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [borrando, setBorrando] = useState(0);
  const cortes = cortesDe(g);
  const mia = rep.id === g.id ? rep : null;
  const dia = tituloDia(g.inicio);
  const fecha = `${dia.principal}, ${dia.secundario}`;
  const titulo = conNotex && g.notex?.titulo;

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

  async function borrar() {
    setBorrando(0);
    try {
      if (mia) await control.cerrar();
      await grabadora.borrar({ id: g.id });
      onCerrar();
      avisar('bien', 'Grabación borrada');
    } catch (e) {
      avisar('mal', String(e.message || e));
    }
    onCambio();
  }

  return (
    <Hoja
      titulo={paso ? 'Detalles' : 'Grabación'}
      paso={paso}
      onVolver={paso ? () => setPaso('') : undefined}
      onCerrar={onCerrar}
    >
      {paso ? (
        <Detalles g={g} cortes={cortes} rep={mia} control={control} />
      ) : (
        <>
          {g.enCurso ? (
            <div className={`portada en-curso ${vivo?.pausaDesde ? 'pausada' : ''}`}>
              {vivo && <Reloj {...vivo} />}
              <p>
                {vivo?.pausaDesde ? 'En pausa · desde' : 'Grabando desde'} {dia.principal === 'Hoy' ? '' : `el ${diaMes(g.inicio)} a `}las {hora(g.inicio)}
              </p>
            </div>
          ) : (
            <div className="portada">
              <h3>{titulo || fecha}</h3>
              <p>{titulo ? `${fecha} · ${horario(g)}` : horario(g)}</p>
              {conNotex && <Origen de={origenDe(g)} nx={g.notex} />}
            </div>
          )}

          {!g.enCurso && <Reproductor g={g} rep={mia} control={control} />}

          <Grupo>
            <Fila
              icono={<IconoCompartir />}
              color="azul"
              nombre="Compartir"
              ir
              onClick={() => grabadora.compartir({ id: g.id }).catch((e) => avisar('mal', String(e.message || e)))}
            />
            <Fila
              icono={<IconoMusica />}
              color="rosa"
              nombre="Guardar en Música"
              valor={guardando ? <span className="girando" /> : null}
              ir={!guardando}
              onClick={guardar}
              disabled={guardando}
            />
            <Fila
              icono={<IconoInfo />}
              color="gris"
              nombre="Detalles"
              valor={g.enCurso ? null : cortes.length ? enCortes(cortes.length) : peso(g.bytes)}
              ir
              onClick={() => setPaso('detalles')}
            />
          </Grupo>

          {conNotex && !g.enCurso && <GrupoNotex g={g} onCambio={onCambio} avisar={avisar} />}

          {!g.enCurso && (
            <Grupo>
              <Fila icono={<IconoTacho />} color="rojo" tono="peligro" nombre="Borrar grabación" onClick={() => setBorrando(1)} />
            </Grupo>
          )}
        </>
      )}

      {/* Borrar pregunta dos veces seguidas: no se puede deshacer. */}
      {borrando === 1 && (
        <Alerta
          titulo="¿Borrar esta grabación?"
          texto={`La del ${fechaHora(g.inicio)}, de ${duracion(g.duracionMs)}. Se borra del teléfono.`}
          accion="Borrar"
          peligro
          onSi={() => setBorrando(2)}
          onNo={() => setBorrando(0)}
        />
      )}
      {borrando === 2 && (
        <Alerta
          key="2"
          titulo="¿Seguro?"
          texto="No se puede deshacer. Si no la guardaste en Música ni la compartiste, se pierde para siempre."
          accion="Sí, borrar"
          no="No, dejarla"
          peligro
          invertida
          onSi={borrar}
          onNo={() => setBorrando(0)}
        />
      )}
    </Hoja>
  );
}

function Detalles({ g, cortes, rep, control }) {
  const partes = g.partes.filter((p) => p.duracionMs > 0);
  const h = huecosDe(g);
  const porQue = [
    h.pausas > 0 && `${h.pausas} ${h.pausas === 1 ? 'pausa' : 'pausas'}: ${duracion(h.enPausa)}`,
    cortes.length > 0 && `${enCortes(cortes.length)}: ${duracion(h.enCortes)}`,
  ].filter(Boolean);
  const enParte = (p) => rep && rep.posicionMs >= p.desdeMs && rep.posicionMs < p.desdeMs + p.duracionMs;
  return (
    <>
      <Grupo>
        <Fila nombre="Empezó" valor={fechaHora(g.inicio)} />
        <Fila nombre="Terminó" valor={g.enCurso ? 'En curso' : g.fin ? fechaHora(g.fin) : '—'} />
        <Fila nombre="Duración" valor={duracion(g.duracionMs)} />
        <Fila nombre="Tamaño" valor={peso(g.bytes)} />
        <Fila
          nombre="Sin grabar"
          tono={cortes.length ? 'ojo' : ''}
          detalle={porQue.join(' · ') || null}
          valor={porQue.length ? duracion(h.enPausa + h.enCortes) : 'Nada'}
        />
      </Grupo>

      {partes.length > 1 && (
        <Grupo titulo="Partes" pie={g.enCurso ? null : 'Tocá una para escuchar desde ahí.'}>
          {partes.map((p, i) => {
            const esta = enParte(p);
            const suena = esta && rep.sonando;
            return (
              <Fila
                key={p.nombre}
                icono={g.enCurso ? null : suena ? <IconoPausa /> : <IconoPlay />}
                tono={esta ? 'elegida' : ''}
                nombre={`Parte ${i + 1}`}
                detalle={`Desde ${reloj(p.desdeMs)}`}
                valor={duracion(p.duracionMs)}
                aria-label={g.enCurso ? undefined : `${suena ? 'Pausar' : 'Escuchar'} parte ${i + 1}`}
                onClick={g.enCurso ? undefined : () => (esta ? control.alternar(g) : control.ir(g, p.desdeMs, true))}
              />
            );
          })}
        </Grupo>
      )}

      {g.eventos.length > 0 && (
        <Grupo titulo="Qué pasó">
          <ol className="historia">
            {h.eventos.map((e, i) => (
              <li key={i} className={e.tipo}>
                <span>
                  {(EVENTOS[e.tipo] || (() => e.tipo))(e)}
                  {e.falta > 0 && <em>{duracion(e.falta)} sin grabar</em>}
                </span>
                <time>{fechaHora(e.t)}</time>
              </li>
            ))}
          </ol>
        </Grupo>
      )}
    </>
  );
}

/** La grabación entera en una sola línea de tiempo (el nativo encadena las partes). */
function Reproductor({ g, rep, control }) {
  const [arrastre, setArrastre] = useState(null);
  const total = rep?.duracionMs || g.duracionMs;
  const pos = Math.min(arrastre ?? rep?.posicionMs ?? 0, total);
  const sonando = !!rep?.sonando;

  return (
    <div className="reproductor">
      <Barra
        total={total}
        pos={pos}
        fluida={sonando && arrastre == null}
        onMover={setArrastre}
        onSoltar={(ms) => {
          setArrastre(null);
          if (ms != null) control.ir(g, ms);
        }}
      />
      <div className="tiempos">
        <span>{reloj(pos)}</span>
        <span>-{reloj(total - pos)}</span>
      </div>
      <div className="controles">
        <button className="saltar" onClick={() => control.saltar(g, -15000)} aria-label="15 segundos atrás">
          <IconoSaltar atras />
        </button>
        <button
          className="play"
          onClick={() => {
            tacto.toque();
            control.alternar(g);
          }}
          aria-label={sonando ? 'Pausa' : 'Reproducir'}
        >
          {sonando ? <IconoPausa /> : <IconoPlay />}
        </button>
        <button className="saltar" onClick={() => control.saltar(g, 15000)} aria-label="15 segundos adelante">
          <IconoSaltar />
        </button>
      </div>
    </div>
  );
}

/**
 * La barra de posición, hecha a mano: el `<input type="range">` del WebView
 * de Android no siempre toma los arrastres. Tocar salta; arrastrar mueve y
 * salta al soltar. Mientras se arrastra engorda, como la de Música del iPhone.
 */
function Barra({ total, pos, fluida, onMover, onSoltar }) {
  const ref = useRef(null);
  const ultimo = useRef(null);
  const [tomada, setTomada] = useState(false);

  const msEn = (x) => {
    const r = ref.current.getBoundingClientRect();
    return Math.round(Math.max(0, Math.min(1, (x - r.left) / r.width)) * total);
  };
  const bajar = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setTomada(true);
    ultimo.current = msEn(e.clientX);
    onMover(ultimo.current);
  };
  const mover = (e) => {
    if (ultimo.current == null) return;
    ultimo.current = msEn(e.clientX);
    onMover(ultimo.current);
  };
  const soltar = (vale) => {
    if (ultimo.current == null) return;
    const ms = ultimo.current;
    ultimo.current = null;
    setTomada(false);
    onSoltar(vale ? ms : null);
  };
  const tecla = (e) => {
    const paso = e.key === 'ArrowRight' ? 15000 : e.key === 'ArrowLeft' ? -15000 : 0;
    if (paso) onSoltar(Math.max(0, Math.min(total, pos + paso)));
  };

  const avance = total ? pos / total : 0;
  return (
    <div
      ref={ref}
      className={`barra ${tomada ? 'tomada' : ''} ${fluida ? 'fluida' : ''}`}
      role="slider"
      tabIndex={0}
      aria-label="Posición"
      aria-valuemin={0}
      aria-valuemax={Math.round(total / 1000)}
      aria-valuenow={Math.round(pos / 1000)}
      aria-valuetext={reloj(pos)}
      onPointerDown={bajar}
      onPointerMove={mover}
      onPointerUp={() => soltar(true)}
      onPointerCancel={() => soltar(false)}
      onKeyDown={tecla}
    >
      <div className="pista">
        <div className="lleno" style={{ transform: `translateX(${(avance - 1) * 100}%)` }} />
      </div>
      <div className="riel" style={{ transform: `translateX(${avance * 100}%)` }}>
        <div className="perilla" />
      </div>
    </div>
  );
}
