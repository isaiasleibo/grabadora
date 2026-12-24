import { memo, useLayoutEffect, useRef, useState } from 'react';
import { claveDia, duracion, hora, peso, tituloDia } from './lib/formato.js';
import { cortesDe, enCortes, horario } from './Ficha.jsx';
import { Origen, origenDe } from './Notex.jsx';
import { Reloj } from './Grabar.jsx';
import { Grupo } from './ui.jsx';
import { IconoIr, IconoNota, IconoOnda, IconoPausa, IconoPlay } from './Iconos.jsx';

const FILTROS = [
  { k: 'todas', t: 'Todas' },
  { k: 'telefono', t: 'Teléfono' },
  { k: 'notex', t: 'NoteX' },
];
const CLAVE_FILTRO = 'grabadora/filtro/v1';
const SIN_NOTAS = [];

/** La lista, por día. El filtro y todo lo de NoteX aparecen solo si está conectado. */
export default function Grabaciones({ lista, rep, control, vivo, conNotex, notas, onAbrir, onAbrirNota }) {
  const [elegido, setElegido] = useState(() => {
    try {
      return localStorage.getItem(CLAVE_FILTRO) || 'todas';
    } catch {
      return 'todas';
    }
  });
  // Al cambiar de filtro la lista entra desde el lado de la opción que se tocó.
  const cuerpo = useRef(null);
  const sentido = useRef(0);
  useLayoutEffect(() => {
    const d = sentido.current;
    sentido.current = 0;
    if (!d || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cuerpo.current?.animate([{ opacity: 0, transform: `translateX(${d * 16}px)` }, { opacity: 1, transform: 'none' }], {
      duration: 300,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
    });
  }, [elegido]);
  const lugar = (f) => FILTROS.findIndex((x) => x.k === f);
  const elegir = (f) => {
    sentido.current = Math.sign(lugar(f) - lugar(elegido));
    setElegido(f);
    try {
      localStorage.setItem(CLAVE_FILTRO, f);
    } catch {
      /* se olvida al cerrar */
    }
  };

  if (!lista) return null;
  const { grabaciones } = lista;
  // El filtro guardado de cuando había NoteX no puede esconder nada si ya no está.
  const filtro = conNotex ? elegido : 'telefono';
  const ajenas = conNotex ? notas : SIN_NOTAS;

  // Las del teléfono y las notas de NoteX que no salieron de acá, juntas y de la
  // más nueva a la más vieja. En el filtro de NoteX van también las subidas
  // desde acá (una sola vez cada una: como grabación del teléfono).
  const items = [
    ...(filtro === 'notex' ? grabaciones.filter((g) => origenDe(g) === 'ambos') : grabaciones).map((g) => ({ k: g.id, t: g.inicio, ms: g.duracionMs, g })),
    ...(filtro !== 'telefono' ? ajenas.map((n) => ({ k: `nx-${n.nota}`, t: n.creada, ms: n.duracionMs || 0, n })) : []),
  ].sort((a, b) => b.t - a.t);
  const dias = [];
  for (const it of items) {
    const k = claveDia(it.t);
    if (dias.at(-1)?.k !== k) dias.push({ k, inicio: it.t, items: [] });
    dias.at(-1).items.push(it);
  }

  return (
    <>
      {conNotex && (
        <div className="segmentado" role="tablist" aria-label="Qué mostrar" style={{ '--en': lugar(filtro) }}>
          <span className="pastilla" aria-hidden="true" />
          {FILTROS.map((f) => (
            <button key={f.k} role="tab" aria-selected={filtro === f.k} className={filtro === f.k ? 'activo' : ''} onClick={() => elegir(f.k)}>
              {f.t}
            </button>
          ))}
        </div>
      )}

      <div ref={cuerpo}>
        {items.length === 0 ? (
          <div className="vacio">
            <span>
              <IconoOnda />
            </span>
            <h2>{filtro === 'notex' ? 'No hay notas' : 'No hay grabaciones'}</h2>
            <p>{filtro === 'notex' ? 'Las que subas a NoteX van a aparecer acá.' : 'Lo que grabes va a aparecer acá, ordenado por día.'}</p>
          </div>
        ) : (
          dias.map((d) => {
            const t = tituloDia(d.inicio);
            return (
              <Grupo
                key={d.k}
                className="dia"
                titulo={
                  <>
                    {t.principal} <small>{t.secundario}</small>
                  </>
                }
                dato={duracion(d.items.reduce((s, it) => s + it.ms, 0))}
              >
                {d.items.map((it) =>
                  it.g?.enCurso ? (
                    <EnCurso key={it.k} g={it.g} vivo={vivo} onAbrir={onAbrir} />
                  ) : it.g ? (
                    <Grabacion
                      key={it.k}
                      g={it.g}
                      cargada={rep.id === it.g.id}
                      sonando={rep.id === it.g.id && rep.sonando}
                      control={control}
                      conNotex={conNotex}
                      onAbrir={onAbrir}
                    />
                  ) : (
                    <Nota key={it.k} n={it.n} onAbrir={onAbrirNota} />
                  )
                )}
              </Grupo>
            );
          })
        )}
      </div>
    </>
  );
}

// Las filas van con memo y reciben solo cosas estables: mientras algo suena, la
// posición cambia cuatro veces por segundo y no hay que redibujar la lista entera.

/** El círculo reproduce ahí mismo; el resto de la fila abre la ficha. */
const Grabacion = memo(function Grabacion({ g, cargada, sonando, control, conNotex, onAbrir }) {
  const cortes = cortesDe(g).length;
  const titulo = conNotex && g.notex?.estado === 'listo' && g.notex.titulo;
  const origen = conNotex ? origenDe(g) : 'telefono';
  return (
    <div className={`grabacion de-${origen} ${cargada ? 'cargada' : ''}`}>
      <button className="play-fila" onClick={() => control.alternar(g)} aria-label={`${sonando ? 'Pausar' : 'Reproducir'} la de las ${hora(g.inicio)}`}>
        {sonando ? <IconoPausa /> : <IconoPlay />}
      </button>
      <button className="cuerpo-fila" onClick={() => onAbrir(g.id)}>
        <span className="texto-fila">
          <span className="nombre">{titulo || horario(g)}</span>
          <span className="detalle">
            {titulo ? horario(g) : peso(g.bytes)}
            {cortes > 0 && <span className="cortes"> · {enCortes(cortes)}</span>}
          </span>
          {conNotex && <Origen de={origen} nx={g.notex} />}
        </span>
        <span className="valor">{duracion(g.duracionMs)}</span>
        <span className="ir">
          <IconoIr />
        </span>
      </button>
    </div>
  );
});

/** La que se está grabando: nada más que eso y el tiempo, corriendo. No se escucha hasta que termine. */
const EnCurso = memo(function EnCurso({ g, vivo, onAbrir }) {
  const pausada = !!vivo?.pausaDesde;
  return (
    <div className={`grabacion en-curso ${pausada ? 'pausada' : ''}`}>
      <span className="play-fila" aria-hidden="true">
        <IconoOnda />
      </span>
      <button className="cuerpo-fila" onClick={() => onAbrir(g.id)}>
        <span className="texto-fila">
          <span className="nombre">{pausada ? 'En pausa' : 'Grabando'}</span>
          <span className="detalle">Desde las {hora(g.inicio)}</span>
        </span>
        {vivo && <Reloj {...vivo} className="valor" />}
        <span className="ir">
          <IconoIr />
        </span>
      </button>
    </div>
  );
});

/** Una nota de NoteX que no se grabó con esta app. */
const Nota = memo(function Nota({ n, onAbrir }) {
  return (
    <div className="grabacion de-notex">
      <span className="play-fila" aria-hidden="true">
        <IconoNota />
      </span>
      <button className="cuerpo-fila" onClick={() => onAbrir(n)}>
        <span className="texto-fila">
          <span className="nombre">{n.titulo || 'Sin título'}</span>
          <span className="detalle">{hora(n.creada)}</span>
          <Origen de="notex" />
        </span>
        <span className="valor">{n.duracionMs ? duracion(n.duracionMs) : ''}</span>
        <span className="ir">
          <IconoIr />
        </span>
      </button>
    </div>
  );
});
