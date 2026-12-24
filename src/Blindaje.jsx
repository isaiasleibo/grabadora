import { useCallback, useState } from 'react';
import { grabadora } from './lib/grabadora.js';
import { Fila, Grupo, Hoja } from './ui.jsx';
import { IconoEscudo, IconoTilde } from './Iconos.jsx';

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
    texto: 'Para avisarte si la grabación se frena y hace falta un toque para retomarla. Cuáles se ven se elige en Ajustes, en Notificaciones.',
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

/** Todas las protecciones con su estado. La usan también Grabar y la barra de abajo para avisar qué falta. */
export function itemsBlindaje(p, manual) {
  if (!p) return [];
  return [
    ...GENERALES.map((g) => ({ ...g, ok: !!p[g.k] })),
    ...(p.xiaomi ? XIAOMI.map((x) => ({ ...x, ok: !!manual[x.k], manual: true })) : []),
  ];
}

/** De qué color va el escudo: verde si está todo, naranja si falta algo, rojo si falta algo clave. */
export const colorBlindaje = (faltan, faltanClave) => (faltanClave ? 'rojo' : faltan ? 'naranja' : 'verde');

/** La hoja de Ajustes: la lista de protecciones y, en otro paso, cada una con su botón. */
export default function HojaBlindaje({ protecciones: p, manual, marcar, onCambio, onCerrar }) {
  const [abierta, setAbierta] = useState(null);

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
  const faltan = items.filter((i) => !i.ok).length;
  const faltanClave = items.filter((i) => i.clave && !i.ok).length;
  const uno = items.find((i) => i.k === abierta);

  const grupo = (titulo, cuales, pie) =>
    cuales.length > 0 && (
      <Grupo titulo={titulo} pie={pie}>
        {cuales.map((i) => (
          <Fila
            key={i.k}
            icono={i.ok ? <IconoTilde /> : <b>!</b>}
            color={i.ok ? 'verde' : i.clave ? 'rojo' : 'naranja'}
            nombre={i.titulo}
            valor={i.ok ? (i.manual ? 'Hecho' : 'Listo') : 'Falta'}
            ir
            onClick={() => setAbierta(i.k)}
          />
        ))}
      </Grupo>
    );

  return (
    <Hoja titulo={uno ? uno.titulo : 'Blindaje'} paso={uno?.k || ''} onVolver={uno ? () => setAbierta(null) : undefined} onCerrar={onCerrar}>
      {uno ? (
        <>
          <div className="portada">
            <span className="cuadradito grande" style={{ background: `var(--${uno.ok ? 'verde' : uno.clave ? 'rojo' : 'naranja'})` }}>
              {uno.ok ? <IconoTilde /> : <b>!</b>}
            </span>
            <h3>{uno.ok ? (uno.manual ? 'Hecho' : 'Está prendido') : 'Falta prenderlo'}</h3>
            <p>{uno.texto}</p>
            {uno.ayuda && !uno.ok && <p className="ayuda">{uno.ayuda}</p>}
          </div>
          <div className="botonera">
            {!uno.sinBoton && (!uno.ok || uno.manual) && (
              <button className="boton lleno" onClick={() => activar(uno.k)}>
                Abrir ajuste
              </button>
            )}
            {uno.manual && (
              <button className={`boton ${uno.sinBoton && !uno.ok ? 'lleno' : ''}`} onClick={() => marcar(uno.k)}>
                {uno.ok ? 'Desmarcar' : 'Ya lo hice'}
              </button>
            )}
            {uno.ayuda && !uno.ok && (
              <button className="boton" onClick={() => grabadora.abrir({ cual: 'app' }).catch(() => {})}>
                Ajustes de la app
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="portada">
            <span className="cuadradito grande" style={{ background: `var(--${colorBlindaje(faltan, faltanClave)})` }}>
              <IconoEscudo ok={!faltan} />
            </span>
            <h3>{faltan ? `${items.length - faltan} de ${items.length} listas` : 'Todo prendido'}</h3>
            <p>
              {!faltan
                ? 'Lo único que la frena es que la detengas vos, o "Forzar detención" en los ajustes de Android.'
                : faltanClave
                  ? 'Sin las protecciones clave, la grabación puede cortarse.'
                  : 'Lo clave está. Lo que falta la hace todavía más difícil de frenar.'}
            </p>
          </div>
          {grupo('Clave', items.filter((i) => i.clave))}
          {grupo('Refuerzos', items.filter((i) => !i.clave && !i.manual))}
          {grupo(`Propio de ${p.fabricante}`, items.filter((i) => i.manual), 'Estos no se pueden comprobar solos: los marcás vos.')}
        </>
      )}
    </Hoja>
  );
}
