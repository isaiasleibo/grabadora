import { useCallback, useState } from 'react';
import { grabadora } from './lib/grabadora.js';

/**
 * Cada ajuste del teléfono que ayuda a que la grabación no se corte, con su
 * estado y el botón que lleva a la pantalla donde se prende.
 */
const GENERALES = [
  {
    k: 'microfono',
    titulo: 'Micrófono',
    texto: 'Sin este permiso no hay nada que grabar.',
    clave: true,
  },
  {
    k: 'avisos',
    titulo: 'Notificaciones',
    texto: 'Android exige una notificación fija para dejar el micrófono abierto. Si la deslizás, vuelve sola al instante; lo único que la esconde es apagar las notificaciones de la app (o el canal "Grabación en curso") en los ajustes, y eso se marca acá.',
    clave: true,
  },
  {
    k: 'bateria',
    titulo: 'Sin límite de batería',
    texto: 'Que el ahorro de batería nunca la duerma. Es lo que más cortes evita.',
    clave: true,
  },
  {
    k: 'superponer',
    titulo: 'Mostrar sobre otras apps',
    texto: 'Le deja retomar sola al reiniciar el teléfono o si Android la cierra, sin que la tengas que abrir.',
    clave: true,
  },
  {
    k: 'guardian',
    titulo: 'Guardián (accesibilidad)',
    texto: 'Un vigía que Android nunca cierra y que arranca solo al encender. Además deja grabar durante llamadas. No lee la pantalla.',
    ayuda:
      'Si Android dice "ajuste restringido": andá a Ajustes de la app (botón de abajo), tocá ⋮ arriba a la derecha → "Permitir ajustes restringidos", y volvé a intentar.',
  },
  {
    k: 'alarmas',
    titulo: 'Alarmas exactas',
    texto: 'El vigía que se despierta cada minuto a revisar que siga grabando.',
  },
  {
    k: 'pantallaCompleta',
    titulo: 'Avisos a pantalla completa',
    texto: 'Si alguna vez no puede retomar sola, te lo muestra como una alarma para que la retomes de un toque.',
  },
  {
    k: 'inactividad',
    titulo: 'No pausar por falta de uso',
    texto: 'Que Android no le quite los permisos si pasás meses sin abrirla. Con el guardián prendido, Android ya la excluye solo (por eso ese ajuste aparece gris).',
  },
];

// Xiaomi no deja saber si están prendidos: los marcás vos.
const XIAOMI = [
  {
    k: 'xiaomiInicio',
    titulo: 'Inicio automático',
    texto: 'Prendelo para la Grabadora. Sin esto, Xiaomi no la deja arrancar al encender el teléfono.',
  },
  {
    k: 'xiaomiPermisos',
    titulo: 'Ventanas en segundo plano',
    texto: 'En "Otros permisos", permití "Mostrar ventanas emergentes en segundo plano" y "Abrir ventanas nuevas mientras se ejecuta en segundo plano".',
  },
  {
    k: 'xiaomiBateria',
    titulo: 'Ahorro de batería de Xiaomi',
    texto: 'Elegí "Sin restricciones". Es distinto del ajuste de batería de Android de arriba.',
  },
  {
    k: 'xiaomiCandado',
    titulo: 'Candado en recientes',
    texto: 'Abrí la vista de apps recientes, mantené apretada la Grabadora y tocá el candado. Así "limpiar todo" no la cierra.',
    sinBoton: true,
  },
];

const CLAVE_MANUAL = 'grabadora/manual/v1';
function leerManual() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_MANUAL) || '{}');
  } catch {
    return {};
  }
}

/** Lo que el usuario marcó a mano (los ajustes de Xiaomi), recordado en el teléfono. */
export function useManual() {
  const [manual, setManual] = useState(leerManual);
  const marcar = useCallback((k) => {
    setManual((antes) => {
      const m = { ...antes, [k]: !antes[k] };
      try {
        localStorage.setItem(CLAVE_MANUAL, JSON.stringify(m));
      } catch {
        /* sin almacenamiento: se olvida al cerrar */
      }
      return m;
    });
  }, []);
  return [manual, marcar];
}

/** Todas las protecciones con su estado. La usa también la barra de abajo para avisar qué falta. */
export function itemsBlindaje(p, manual) {
  if (!p) return [];
  return [
    ...GENERALES.map((g) => ({ ...g, ok: !!p[g.k] })),
    ...(p.xiaomi ? XIAOMI.map((x) => ({ ...x, ok: !!manual[x.k], manual: true })) : []),
  ];
}

export default function Blindaje({ protecciones: p, manual, marcar, onCambio }) {
  const [abierto, setAbierto] = useState(null);

  if (!p) return null;

  async function activar(k) {
    if (k === 'microfono' || (k === 'avisos' && p.android >= 33 && !p.avisos)) {
      await grabadora.requestPermissions().catch(() => {});
      // Si ya lo negó dos veces, Android no vuelve a preguntar: a los ajustes.
      const nuevo = await grabadora.protecciones().catch(() => p);
      if (!nuevo[k]) await grabadora.abrir({ cual: k === 'microfono' ? 'app' : 'avisos' }).catch(() => {});
    } else {
      await grabadora.abrir({ cual: k }).catch(() => {});
    }
    onCambio();
  }

  const items = itemsBlindaje(p, manual);
  const listos = items.filter((i) => i.ok).length;
  const faltanClave = items.filter((i) => i.clave && !i.ok).length;

  return (
    <section className="panel blindaje">
      <div className="titulo-seccion">
        <h2>Protecciones</h2>
        <span className={`marcador ${listos === items.length ? 'completo' : faltanClave ? 'flojo' : ''}`}>
          {listos} de {items.length}
        </span>
      </div>
      <p className="bajada">
        {listos === items.length
          ? 'Está todo prendido. Lo único que la frena es que la detengas vos (o "Forzar detención" en los ajustes de Android).'
          : faltanClave
            ? `${faltanClave === 1 ? 'Falta 1 protección clave' : `Faltan ${faltanClave} protecciones clave`}: sin ${faltanClave === 1 ? 'ella' : 'ellas'} la grabación puede cortarse.`
            : 'Lo clave está. Lo que falta la hace todavía más difícil de frenar.'}
      </p>

      <ul className="protecciones">
        {items.map((i, n) => (
          <li key={i.k} className={i.ok ? 'ok' : ''}>
            {p.xiaomi && n === GENERALES.length && <div className="separador">Propio de {p.fabricante}</div>}
            <button className="fila" onClick={() => setAbierto(abierto === i.k ? null : i.k)} aria-expanded={abierto === i.k}>
              <span className="tilde" aria-hidden="true">
                {i.ok ? '✓' : ''}
              </span>
              <span className="nombre">
                {i.titulo}
                {i.clave && !i.ok && <span className="etiqueta">clave</span>}
              </span>
              <span className="estado">{i.ok ? (i.manual ? 'Hecho' : 'Listo') : 'Falta'}</span>
            </button>
            {abierto === i.k && (
              <div className="detalle">
                <p>{i.texto}</p>
                {i.ayuda && <p className="ayuda">{i.ayuda}</p>}
                <div className="acciones">
                  {!i.sinBoton && (!i.ok || i.manual) && (
                    <button className="boton" onClick={() => activar(i.k)}>
                      Abrir ajuste
                    </button>
                  )}
                  {i.ayuda && (
                    <button className="boton secundario" onClick={() => grabadora.abrir({ cual: 'app' })}>
                      Ajustes de la app
                    </button>
                  )}
                  {i.manual && (
                    <button className="boton secundario" onClick={() => marcar(i.k)}>
                      {i.ok ? 'Desmarcar' : 'Ya lo hice'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
