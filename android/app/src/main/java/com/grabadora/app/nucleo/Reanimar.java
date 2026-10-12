package com.grabadora.app.nucleo;

import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import android.util.Log;

import androidx.core.content.ContextCompat;

/**
 * Volver a grabar desde atrás: lo llaman el arranque del teléfono, los vigías,
 * el guardián y el manejador de cuelgues.
 *
 * Prueba las dos puertas a la vez, porque Android no avisa cuál le cierra:
 *  - abrir el Lanzador (pasa al frente un instante y arranca el micrófono con
 *    permiso pleno). Necesita "mostrar sobre otras apps" o el guardián.
 *  - arrancar el servicio directo. Sirve si Android lo permite desde atrás
 *    (sin optimización de batería, desde una alarma exacta o al encender).
 * Si ninguna anda, el servicio deja la notificación de "tocá para retomar".
 */
public final class Reanimar {

    private static final String TAG = "Grabadora";

    private Reanimar() {}

    public static void intentar(Context c, String motivo) {
        if (!Estado.activa(c)) return;
        Vigia.programar(c);
        if (GrabadoraService.vivo()) return;
        Log.i(TAG, "reanimando: " + motivo);
        abrirLanzador(c, motivo);
        Intent i = new Intent(c, GrabadoraService.class).putExtra(GrabadoraService.EXTRA_MOTIVO, motivo);
        try {
            ContextCompat.startForegroundService(c, i);
        } catch (Exception e) {
            Log.w(TAG, "Android no dejó arrancar el servicio desde atrás", e);
            Avisos.alertaRetomar(c);
        }
    }

    public static boolean puedeAbrirDesdeAtras(Context c) {
        return Settings.canDrawOverlays(c) || Guardian.prendido(c);
    }

    static boolean abrirLanzador(Context c, String motivo) {
        if (!puedeAbrirDesdeAtras(c)) return false;
        try {
            Intent i = new Intent(c, Lanzador.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS)
                .putExtra(GrabadoraService.EXTRA_MOTIVO, motivo);
            c.startActivity(i);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "no se pudo abrir el lanzador", e);
            return false;
        }
    }
}
