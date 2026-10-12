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

export function fechaHora(ms) {
  const d = new Date(ms);
  return `${d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })}`;
}

const H24 = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };

/** 16:17 */
export function hora(ms) {
  return new Date(ms).toLocaleTimeString('es-AR', H24);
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
  const semana = d.toLocaleDateString('es-AR', { weekday: 'long' });
  const fecha = d.toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== hoy.getFullYear() ? { year: 'numeric' } : {}),
  });
  if (claveDia(ms) === claveDia(hoy.getTime())) return { principal: 'Hoy', secundario: `${semana} ${fecha}` };
  if (claveDia(ms) === claveDia(ayer.getTime())) return { principal: 'Ayer', secundario: `${semana} ${fecha}` };
  return { principal: mayuscula(semana), secundario: fecha };
}
