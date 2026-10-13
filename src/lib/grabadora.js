import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * La cara JS del plugin nativo `Grabadora` (android/…/nucleo/GrabadoraPlugin.java).
 *
 * En el navegador no hay grabadora: se usa un simulacro para poder trabajar la
 * interfaz con `npm run dev`.
 */

export const esNativo = Capacitor.isNativePlatform();

const Nativa = registerPlugin('Grabadora');

const simulacro = (() => {
  let activa = false;
  let inicio = 0;
  let pausaDesde = 0;
  let pausadoMs = 0;
  let elegida = '15:bottom';
  const ENTRADAS = [
    { clave: '15:bottom', nombre: 'Micrófono del teléfono (abajo)', tipo: 15, bluetooth: false },
    { clave: '15:back', nombre: 'Micrófono del teléfono (atrás)', tipo: 15, bluetooth: false },
    { clave: '7:40:72:18:6F:ED:C9', nombre: 'JBL TUNE BUDS (Bluetooth)', tipo: 7, bluetooth: true },
  ];
  // Volúmenes de mentira, uno cada 32 ms, como el nativo.
  const t0 = Date.now();
  const simNiveles = (desde) => {
    const fin = Math.floor((Date.now() - t0) / 32);
    const ini = desde < 0 ? fin : Math.max(desde, fin - 256);
    const niveles = [];
    for (let k = ini; k < fin; k++) niveles.push(activa ? Math.abs(Math.sin(k / 7) * Math.sin(k / 23)) * 0.15 : 0);
    return { niveles, nivelSeq: fin };
  };
  const ruta = () => (elegida === 'auto' ? ENTRADAS[0] : ENTRADAS.find((e) => e.clave === elegida) || ENTRADAS[0]);
  const protecciones = {
    microfono: true, avisos: true, bateria: false, superponer: false, alarmas: true,
    pantallaCompleta: false, inactividad: false, guardian: false, fabricante: 'Navegador', xiaomi: true, android: 36,
  };
  return {
    requestPermissions: async () => ({ microfono: true }),
    iniciar: async () => ((activa = true), (inicio = Date.now()), (pausaDesde = 0), (pausadoMs = 0), simulacro.estado()),
    pausar: async () => (activa && !pausaDesde && (pausaDesde = Date.now()), simulacro.estado()),
    reanudar: async () => (pausaDesde && ((pausadoMs += Date.now() - pausaDesde), (pausaDesde = 0)), simulacro.estado()),
    detener: async () => ((activa = false), (pausaDesde = 0), simulacro.estado()),
    estado: async ({ desde } = {}) => ({
      ...(desde != null ? simNiveles(desde) : {}),
      activa, grabando: activa, id: activa ? 'demo' : null, inicio,
      pausada: activa && !!pausaDesde, pausaDesde: activa ? pausaDesde : 0, pausadoMs: activa ? pausadoMs : 0,
      nivel: activa ? Math.random() * 0.2 : 0, mudoMs: 0, problema: null,
      elegida, elegidaDisponible: true,
      entradaClave: activa ? ruta().clave : null, entradaNombre: activa ? ruta().nombre : null,
    }),
    notexCuenta: async () => ({ conectada: false, cuenta: null }),
    notexConectar: async () => ({ conectada: true, cuenta: 'Cuenta de prueba' }),
    notexDesconectar: async () => {},
    notexSubir: async () => {},
    notexSincronizar: async () => {},
    notexAbrir: async () => ({ directo: false }),
    notexOlvidar: async () => {},
    notexNotas: async () => ({
      notas: [
        { nota: 'n1', titulo: 'Resumen de Clase: Modelado de Procesos', creada: Date.now() - 2 * 864e5, duracionMs: 5181e3 },
        { nota: 'n2', titulo: 'Semana 10 - Introducción a la física', creada: Date.now() - 5 * 864e5, duracionMs: 4920e3 },
      ],
    }),
    notexAbrirNota: async () => ({ directo: false }),
    entradas: async () => ({ entradas: ENTRADAS, predeterminada: ENTRADAS[0].clave }),
    elegirEntrada: async ({ clave }) => ((elegida = clave), simulacro.estado()),
    protecciones: async () => ({ ...protecciones }),
    abrir: async ({ cual }) => {
      if (cual in protecciones) protecciones[cual] = true;
    },
    lista: async () => ({
      grabaciones: [
        {
          id: 'demo-1', inicio: Date.now() - 864e5, fin: Date.now() - 80e6, enCurso: false, bytes: 52e6,
          duracionMs: 3 * 36e5 + 12 * 6e4,
          partes: Array.from({ length: 7 }, (_, i) => ({ nombre: `parte-000${i + 1}.aac`, bytes: 7e6, duracionMs: i < 6 ? 18e5 : 72e4, desdeMs: i * 18e5 })),
          eventos: [
            { t: Date.now() - 864e5, tipo: 'inicio' },
            { t: Date.now() - 84e6, tipo: 'retomada', detalle: 'el teléfono se encendió', huecoMs: 61000 },
            { t: Date.now() - 80e6, tipo: 'fin' },
          ],
        },
      ],
      libreBytes: 32e9,
    }),
    borrar: async () => {},
    compartir: async () => {},
    guardarEnMusica: async ({ id }) => (await new Promise((r) => setTimeout(r, 900)), { ruta: `Música/Grabadora/grabacion-${id}.aac` }),
    ...(() => {
      // Un reproductor de mentira que avanza con el reloj.
      const r = { id: null, sonando: false, base: 0, desde: 0, duracionMs: 0 };
      const pos = () => Math.min(r.duracionMs, r.base + (r.sonando ? Date.now() - r.desde : 0));
      const est = () => ({ id: r.id, sonando: r.sonando && pos() < r.duracionMs, posicionMs: pos(), duracionMs: r.duracionMs });
      return {
        reproducir: async ({ id, desdeMs = 0, sonar = true }) =>
          (Object.assign(r, { id, base: desdeMs, desde: Date.now(), sonando: sonar, duracionMs: 3 * 36e5 + 12 * 6e4 }), est()),
        pausarReproduccion: async () => ((r.base = pos()), (r.sonando = false), est()),
        seguirReproduccion: async () => ((r.desde = Date.now()), (r.sonando = true), est()),
        cerrarReproduccion: async () => ((r.id = null), (r.sonando = false), est()),
        estadoReproduccion: async () => est(),
      };
    })(),
  };
})();

export const grabadora = esNativo ? Nativa : simulacro;

/** La URL que el WebView puede reproducir para un archivo del teléfono. */
export const urlArchivo = (ruta) => (esNativo ? Capacitor.convertFileSrc(ruta) : ruta);
