package com.grabadora.app.nucleo;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;

import androidx.core.content.ContextCompat;

/**
 * La puerta entre la interfaz y el grabador.
 *
 * El grabador vive en su propio proceso (":grabadora"): si la interfaz o el
 * WebView se caen, o Android actualiza el WebView, la grabación ni se entera.
 * Como cada proceso tiene su copia de las variables y de las preferencias,
 * todo lo que toca el estado pasa por acá y se ejecuta del lado del grabador.
 */
public class Canal extends ContentProvider {

    public static Uri uri(Context c) {
        return Uri.parse("content://" + c.getPackageName() + ".canal");
    }

    /** Desde la interfaz: `Canal.llamar(c, "estado")`. */
    public static Bundle llamar(Context c, String metodo) {
        return llamar(c, metodo, null);
    }

    public static Bundle llamar(Context c, String metodo, String arg) {
        Bundle r = c.getContentResolver().call(uri(c), metodo, arg, null);
        return r != null ? r : new Bundle();
    }

    @Override
    public Bundle call(String metodo, String arg, Bundle extras) {
        Context c = getContext();
        switch (metodo) {
            case "iniciar": {
                if (!Estado.activa(c)) Estado.nueva(c);
                // Siempre con una entrada elegida: si no hay, la predeterminada del teléfono.
                if (Entradas.AUTO.equals(Estado.entrada(c))) {
                    android.media.AudioDeviceInfo pre = Entradas.predeterminada(Entradas.listar(c));
                    if (pre != null) Estado.entrada(c, Entradas.clave(pre));
                }
                Intent i = new Intent(c, GrabadoraService.class)
                    .putExtra(GrabadoraService.EXTRA_FRENTE, true)
                    .putExtra(GrabadoraService.EXTRA_MOTIVO, "botón grabar");
                ContextCompat.startForegroundService(c, i);
                Vigia.programar(c);
                esperar(true, 4_000);
                break;
            }
            case "detener": {
                Estado.terminar(c); // primero esto: así nada de lo que relanza vuelve a arrancar
                Vigia.cancelar(c);
                Avisos.quitarAlerta(c);
                c.startService(new Intent(c, GrabadoraService.class).setAction(GrabadoraService.ACCION_DETENER));
                esperar(false, 10_000);
                break;
            }
            case "pausar":
                // Solo desde la app: la notificación no tiene botones.
                if (Estado.activa(c)) GrabadoraService.pausar(c, true);
                break;
            case "reanudar":
                GrabadoraService.pausar(c, false);
                break;
            case "elegirEntrada":
                // Queda guardada para las próximas, y si está grabando cambia ya.
                Estado.entrada(c, arg);
                if (GrabadoraService.corriendo) GrabadoraService.cambiarEntrada(c);
                break;
            case "aviso": {
                // "entrada:si", "alerta:no"… Se aplica ya, aunque esté grabando.
                String[] que = arg.split(":");
                boolean si = "si".equals(que[1]);
                Estado.aviso(c, que[0], si);
                if (Estado.AVISO_ENTRADA.equals(que[0])) {
                    if (!si) Avisos.quitarEntrada(c);
                    else if (GrabadoraService.corriendo) Avisos.mostrarEntrada(c, GrabadoraService.entradaNombre);
                } else if (!si) {
                    Avisos.quitarAlerta(c);
                }
                break;
            }
            case "vigilar":
                // El guardián golpea la puerta cada 10 s. Si este proceso estaba
                // muerto, la llamada misma lo revivió.
                Reanimar.intentar(c, "guardián");
                break;
            case "retomar":
                // La interfaz se abrió: está a la vista, así que ahora sí se puede
                // abrir el micrófono si la grabación estaba esperando.
                if (Estado.activa(c) && !GrabadoraService.vivo()) {
                    Intent i = new Intent(c, GrabadoraService.class)
                        .putExtra(GrabadoraService.EXTRA_FRENTE, true)
                        .putExtra(GrabadoraService.EXTRA_MOTIVO, "abriste la app");
                    try {
                        ContextCompat.startForegroundService(c, i);
                    } catch (Exception ignorada) {
                        // el servicio deja su aviso
                    }
                }
                break;
            default:
                break;
        }
        Bundle b = estado(c);
        if ("estado".equals(metodo) && arg != null) {
            long[] proxima = new long[1];
            long desde;
            try {
                desde = Long.parseLong(arg);
            } catch (NumberFormatException e) {
                desde = -1;
            }
            b.putFloatArray("niveles", GrabadoraService.nivelesDesde(desde, proxima));
            b.putLong("nivelSeq", proxima[0]);
        }
        return b;
    }

    private static void esperar(boolean corriendo, long ms) {
        long hasta = SystemClock.elapsedRealtime() + ms;
        while (GrabadoraService.corriendo != corriendo && SystemClock.elapsedRealtime() < hasta) {
            try {
                Thread.sleep(50);
            } catch (InterruptedException e) {
                return;
            }
        }
    }

    private static Bundle estado(Context c) {
        Bundle b = new Bundle();
        boolean activa = Estado.activa(c);
        b.putBoolean("activa", activa);
        b.putBoolean("grabando", activa && GrabadoraService.vivo());
        b.putString("id", activa ? Estado.id(c) : null);
        b.putBoolean("avisoEntrada", Estado.aviso(c, Estado.AVISO_ENTRADA));
        b.putBoolean("avisoAlerta", Estado.aviso(c, Estado.AVISO_ALERTA));
        b.putLong("inicio", activa ? Estado.inicio(c) : 0);
        b.putBoolean("pausada", activa && Estado.pausada(c));
        b.putLong("pausaDesde", activa ? Estado.pausaDesde(c) : 0);
        b.putLong("pausadoMs", activa ? Estado.pausadoMs(c) : 0);
        b.putFloat("nivel", GrabadoraService.corriendo ? GrabadoraService.nivel : 0f);
        b.putLong("mudoMs", GrabadoraService.mudoMs());
        b.putString("problema", GrabadoraService.problema);
        b.putString("elegida", Estado.entrada(c));
        b.putBoolean("elegidaDisponible", GrabadoraService.elegidaDisponible);
        b.putString("entradaClave", GrabadoraService.corriendo ? GrabadoraService.entradaClave : null);
        b.putString("entradaNombre", GrabadoraService.corriendo ? GrabadoraService.entradaNombre : null);
        return b;
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        return null;
    }

    @Override
    public String getType(Uri u) {
        return null;
    }

    @Override
    public Uri insert(Uri u, ContentValues v) {
        return null;
    }

    @Override
    public int delete(Uri u, String s, String[] a) {
        return 0;
    }

    @Override
    public int update(Uri u, ContentValues v, String s, String[] a) {
        return 0;
    }
}
