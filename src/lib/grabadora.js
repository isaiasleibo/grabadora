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
  const avisos = { entrada: true, alerta: true };
  let elegida = '15:bottom';
  let notex = !esNativo && new URLSearchParams(location.search).has('notex');
  const ENTRADAS = [
    { clave: '15:bottom', nombre: 'Micrófono del teléfono (abajo)', tipo: 15, bluetooth: false },
    { clave: '15:back', nombre: 'Micrófono del teléfono (atrás)', tipo: 15, bluetooth: false },
    { clave: '7:00:11:22:33:44:55', nombre: 'Auriculares (Bluetooth)', tipo: 7, bluetooth: true },
  ];
  // Volúmenes de mentira, uno cada 32 ms, como el nativo.
  const t0 = Date.now();
  const simNiveles = (desde) => {
    const fin = Math.floor((Date.now() - t0) / 32);
    const ini = Math.max(desde, fin - 256, 0);
    const niveles = [];
    for (let k = ini; k < fin; k++) niveles.push(activa ? Math.abs(Math.sin(k / 7) * Math.sin(k / 23)) * 0.15 : 0);
    return { niveles, nivelSeq: fin };
  };
  const ruta = () => (elegida === 'auto' ? ENTRADAS[0] : ENTRADAS.find((e) => e.clave === elegida) || ENTRADAS[0]);
  const protecciones = {
    microfono: true, avisos: true, avisoGrabando: true, bateria: false, superponer: false, alarmas: true,
    pantallaCompleta: false, inactividad: false, guardian: false, fabricante: 'Navegador', xiaomi: true, android: 36,
  };
  // Unas grabaciones de mentira: larga con un corte, subida a NoteX, corta y sin partes.
  const borradas = new Set();
  const MIN = 6e4;
  const una = (id, haceMs, min, extra = {}) => {
    const inicio = t0 - haceMs;
    const partes = [];
    for (let m = 0; m < min; m += 30) {
      const dura = Math.min(30, min - m) * MIN;
      partes.push({ nombre: `parte-${partes.length + 1}.aac`, bytes: dura * 4.4, duracionMs: dura, desdeMs: m * MIN });
    }
    return {
      id, inicio, fin: inicio + min * MIN, enCurso: false, bytes: min * MIN * 4.4, duracionMs: min * MIN, partes,
      eventos: [{ t: inicio, tipo: 'inicio' }, { t: inicio + min * MIN, tipo: 'fin' }], ...extra,
    };
  };
  const DIA = 864e5;
  const grabaciones = [
    una('demo-1', 3 * 36e5, 1.2),
    una('demo-2', 5 * 36e5, 47, { notex: { estado: 'listo', titulo: 'Reunión con el equipo de diseño: próximos pasos' } }),
    una('demo-3', DIA, 192, {
      eventos: [
        { t: t0 - DIA, tipo: 'inicio' },
        { t: t0 - DIA + 40 * MIN, tipo: 'retomada', detalle: 'el teléfono se encendió', huecoMs: 61000 },
        { t: t0 - DIA + 193 * MIN, tipo: 'fin' },
      ],
    }),
    una('demo-4', DIA + 3 * 36e5, 12, { notex: { estado: 'procesando' } }),
    una('demo-5', 4 * DIA, 95, { notex: { estado: 'error', error: 'Sin conexión a internet' } }),
  ];
  return {
    requestPermissions: async () => ({ microfono: true }),
    iniciar: async () => ((activa = true), (inicio = Date.now()), (pausaDesde = 0), (pausadoMs = 0), simulacro.estado()),
    pausar: async () => (activa && !pausaDesde && (pausaDesde = Date.now()), simulacro.estado()),
    reanudar: async () => (pausaDesde && ((pausadoMs += Date.now() - pausaDesde), (pausaDesde = 0)), simulacro.estado()),
    ponerAviso: async ({ cual, si }) => ((avisos[cual] = si), simulacro.estado()),
    detener: async () => ((activa = false), (pausaDesde = 0), simulacro.estado()),
    estado: async ({ desde } = {}) => ({
      ...(desde != null ? simNiveles(desde) : {}),
      activa, grabando: activa, id: activa ? 'demo' : null, inicio,
      pausada: activa && !!pausaDesde, pausaDesde: activa ? pausaDesde : 0, pausadoMs: activa ? pausadoMs : 0,
      nivel: activa ? Math.random() * 0.2 : 0, mudoMs: 0, problema: null,
      elegida, elegidaDisponible: true, avisoEntrada: avisos.entrada, avisoAlerta: avisos.alerta,
      entradaClave: activa ? ruta().clave : null, entradaNombre: activa ? ruta().nombre : null,
    }),
    // En el navegador, `?notex` arranca con NoteX conectado.
    notexCuenta: async () => ({ conectada: notex, cuenta: notex ? 'Cuenta de prueba' : null }),
    notexConectar: async () => ((notex = true), { conectada: true, cuenta: 'Cuenta de prueba' }),
    notexDesconectar: async () => void (notex = false),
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
    lista: async () => ({ grabaciones: grabaciones.filter((g) => !borradas.has(g.id)), libreBytes: 32e9 }),
    borrar: async ({ id }) => void borradas.add(id),
    compartir: async () => {},
    guardarEnMusica: async ({ id }) => (await new Promise((r) => setTimeout(r, 900)), { ruta: `Música/Grabadora/grabacion-${id}.aac` }),
    ...(() => {
      // Un reproductor de mentira que avanza con el reloj.
      const r = { id: null, sonando: false, base: 0, desde: 0, duracionMs: 0 };
      const pos = () => Math.min(r.duracionMs, r.base + (r.sonando ? Date.now() - r.desde : 0));
      const est = () => ({ id: r.id, sonando: r.sonando && pos() < r.duracionMs, posicionMs: pos(), duracionMs: r.duracionMs });
      return {
        reproducir: async ({ id, desdeMs = 0, sonar = true }) =>
          (Object.assign(r, { id, base: desdeMs, desde: Date.now(), sonando: sonar, duracionMs: grabaciones.find((g) => g.id === id).duracionMs }), est()),
        pausarReproduccion: async () => ((r.base = pos()), (r.sonando = false), est()),
        seguirReproduccion: async () => ((r.desde = Date.now()), (r.sonando = true), est()),
        cerrarReproduccion: async () => ((r.id = null), (r.sonando = false), est()),
        estadoReproduccion: async () => est(),
      };
    })(),
  };
})();

export const grabadora = esNativo ? Nativa : simulacro;
