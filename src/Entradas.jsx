import { useEffect, useRef, useState } from 'react';
import { hora } from './lib/formato.js';
import { Fila, Grupo, Hoja } from './ui.jsx';
import { IconoMic } from './Iconos.jsx';

/**
 * Por dónde entra el sonido: una fila que dice cuál es, y la hoja para
 * cambiarla. Grabando muestra la que está en uso de verdad, y avisa si cambió
 * sola (se conectó o desconectó algo).
 */
export default function Entrada({ info, estado, onElegir }) {
  const [abierta, setAbierta] = useState(false);
  const [cambio, setCambio] = useState(null);
  const previa = useRef(null);
  const { activa, entradaClave, entradaNombre } = estado;

  useEffect(() => {
    if (!activa) {
      previa.current = null;
      setCambio(null);
      return;
    }
    if (!entradaClave) return;
    if (previa.current && previa.current.clave !== entradaClave) {
      setCambio({ de: previa.current.nombre, a: entradaNombre, t: Date.now() });
    }
    previa.current = { clave: entradaClave, nombre: entradaNombre };
  }, [activa, entradaClave, entradaNombre]);

  // El aviso de cambio se queda un rato y se va solo.
  useEffect(() => {
    if (!cambio) return;
    const t = setTimeout(() => setCambio(null), 60000);
    return () => clearTimeout(t);
  }, [cambio]);

  if (!info) return null;
  // Siempre hay una elegida: si la guardada no está conectada, la predeterminada del teléfono.
  const elegida = info.entradas.some((e) => e.clave === estado.elegida) ? estado.elegida : info.predeterminada;
  const nombre = activa ? entradaNombre || 'Averiguando…' : info.entradas.find((e) => e.clave === elegida)?.nombre;

  let pie = null;
  if (activa && !estado.elegidaDisponible) {
    pie = 'La que elegiste se desconectó. Sigue grabando con la que tiene Android; cuando vuelva, la toma sola.';
  } else if (cambio) {
    pie = `Cambió a las ${hora(cambio.t)}: antes entraba por ${cambio.de}.`;
  }

  return (
    <>
      <Grupo className={pie ? 'con-alerta' : ''} pie={pie}>
        <Fila icono={<IconoMic />} color="rojo" nombre="Entrada de audio" detalle={nombre} ir onClick={() => setAbierta(true)} />
      </Grupo>

      {abierta && (
        <Hoja titulo="Entrada de audio" onCerrar={() => setAbierta(false)}>
          <Grupo pie={activa ? 'La grabación no se corta: sigue por la nueva.' : 'Por dónde va a entrar el sonido cuando grabes.'}>
            {info.entradas.map((e) => (
              <Fila
                key={e.clave}
                nombre={e.nombre}
                detalle={
                  [
                    activa && e.clave === entradaClave && 'En uso',
                    e.clave === info.predeterminada && 'Predeterminada',
                    e.bluetooth && 'Calidad de llamada; lo que suene en el teléfono puede salir por ahí',
                  ]
                    .filter(Boolean)
                    .join(' · ') || null
                }
                tilde={e.clave === elegida}
                aria-pressed={e.clave === elegida}
                onClick={() => onElegir(e.clave)}
              />
            ))}
          </Grupo>
        </Hoja>
      )}
    </>
  );
}
