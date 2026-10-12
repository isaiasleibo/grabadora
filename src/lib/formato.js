const dos = (n) => String(n).padStart(2, '0');

/** 1:02:03, o 2:03 si no llega a la hora. */
export function reloj(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${dos(m)}:${dos(s % 60)}` : `${m}:${dos(s % 60)}`;
}

/** "3 h 12 min", "12 min", "40 s". */
export function duracion(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

export function peso(bytes) {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1).replace('.', ',')} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

// Los formateadores se arman una sola vez: `toLocaleDateString` arma uno nuevo
// en cada llamada (un cuarto de milisegundo en el teléfono), y con cien
// grabaciones en la lista eso solo trababa el cambio de pestaña.
const formato = (opciones) => new Intl.DateTimeFormat('es-AR', opciones);
const F_HORA = formato({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const F_DIA_CORTO = formato({ day: 'numeric', month: 'short' });
const F_SEMANA = formato({ weekday: 'long' });
const F_FECHA = formato({ day: 'numeric', month: 'long' });
const F_FECHA_ANIO = formato({ day: 'numeric', month: 'long', year: 'numeric' });
const F_DIA_MES = formato({ day: 'numeric', month: 'numeric' });

export function fechaHora(ms) {
  return `${F_DIA_CORTO.format(ms)}, ${F_HORA.format(ms)}`;
}

/** 16:17 */
export function hora(ms) {
  return F_HORA.format(ms);
}

/** 9/10 */
export function diaMes(ms) {
  return F_DIA_MES.format(ms);
}

/** Clave del día (local) para agrupar: 2026-10-09. */
export function claveDia(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * El título de un día: { principal: 'Hoy' | 'Ayer' | 'Lunes', secundario: 'jueves 9 de octubre' }.
 * El día de la semana aparece siempre, en uno u otro.
 */
export function tituloDia(ms) {
  const d = new Date(ms);
  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  const semana = F_SEMANA.format(d);
  const fecha = (d.getFullYear() !== hoy.getFullYear() ? F_FECHA_ANIO : F_FECHA).format(d);
  if (claveDia(ms) === claveDia(hoy.getTime())) return { principal: 'Hoy', secundario: `${semana} ${fecha}` };
  if (claveDia(ms) === claveDia(ayer.getTime())) return { principal: 'Ayer', secundario: `${semana} ${fecha}` };
  return { principal: mayuscula(semana), secundario: fecha };
}
