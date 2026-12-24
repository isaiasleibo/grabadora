import { peso } from './lib/formato.js';
import { colorBlindaje } from './Blindaje.jsx';
import { Fila, Grupo, Interruptor } from './ui.jsx';
import { IconoAviso, IconoCampana, IconoDisco, IconoEscudo, IconoMic, IconoNota, IconoOnda } from './Iconos.jsx';

/** Las filas de Ajustes. Cada una abre su hoja (las muestra App). */
export default function Ajustes({ lista, notex, total, faltan, faltanClave, onAbrir, estado, protecciones, onAviso, onAvisoGrabando }) {
  const bytes = lista?.grabaciones.reduce((s, g) => s + g.bytes, 0) || 0;
  return (
    <>
      <Grupo titulo="Grabación" pie="Lo que hace falta prender en el teléfono para que nada corte la grabación.">
        <Fila
          icono={<IconoEscudo ok={!faltan} />}
          color={colorBlindaje(faltan, faltanClave)}
          nombre="Blindaje"
          valor={total ? (faltan ? `${faltan === 1 ? 'Falta' : 'Faltan'} ${faltan}` : 'Completo') : ''}
          ir
          onClick={() => onAbrir('blindaje')}
        />
      </Grupo>

      {estado && protecciones && (
        <Grupo
          titulo="Notificaciones"
          pie={
            protecciones.avisos
              ? 'Mientras graba, Android obliga a mostrar la de “Grabando”: se oculta solo desde sus ajustes. Ocultarla no corta la grabación.'
              : 'Las notificaciones de la app están apagadas en Android. Tocá “Grabando” para prenderlas.'
          }
        >
          <Fila
            icono={<IconoCampana />}
            color="rojo"
            nombre="Grabando"
            detalle="Se cambia en Android"
            valor={protecciones.avisoGrabando ? 'Visible' : 'Oculta'}
            ir
            onClick={onAvisoGrabando}
          />
          <Interruptor
            icono={<IconoMic />}
            color="gris"
            nombre="Entrada de sonido"
            detalle="Por qué micrófono está grabando"
            si={estado.avisoEntrada}
            disabled={!protecciones.avisos}
            onCambio={(si) => onAviso('entrada', si)}
          />
          <Interruptor
            icono={<IconoAviso />}
            color="naranja"
            nombre="Si se frena"
            detalle={estado.avisoAlerta ? 'Suena si hace falta que la retomes' : 'No te vas a enterar si se frena'}
            si={estado.avisoAlerta}
            disabled={!protecciones.avisos}
            onCambio={(si) => onAviso('alerta', si)}
          />
        </Grupo>
      )}

      <Grupo titulo="Integraciones" pie={notex ? null : 'Opcional. La grabadora funciona completa sin conectarlo.'}>
        <Fila
          icono={<IconoNota />}
          color="violeta"
          nombre="NoteX"
          detalle="Transcribe y resume tus grabaciones"
          valor={notex ? 'Conectado' : 'No'}
          ir
          onClick={() => onAbrir('notex')}
        />
      </Grupo>

      {lista && (
        <Grupo titulo="Almacenamiento" pie="Si desinstalás la app, las grabaciones se borran. Guardá en Música las que quieras conservar.">
          <Fila icono={<IconoOnda />} color="azul" nombre="Grabaciones" valor={lista.grabaciones.length ? peso(bytes) : 'Ninguna'} />
          <Fila
            icono={<IconoDisco />}
            color="gris"
            nombre="Libre en el teléfono"
            detalle={`Alcanza para unas ${Math.floor(lista.libreBytes / 16.1e6).toLocaleString('es-AR')} h más`}
            valor={peso(lista.libreBytes)}
          />
        </Grupo>
      )}
    </>
  );
}
