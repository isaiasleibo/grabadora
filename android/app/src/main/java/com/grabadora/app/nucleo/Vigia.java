package com.grabadora.app.nucleo;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;

/**
 * El vigía: una alarma que se despierta cada minuto y revisa que se esté
 * grabando. Anda también con el teléfono en reposo profundo, aunque ahí
 * Android la espacia a cada varios minutos. Una alarma exacta, además,
 * es de las pocas cosas que dejan arrancar un servicio desde atrás.
 *
 * `pronto` es la misma alarma de una sola vez, para relanzar a los segundos
 * después de un cuelgue o de que Android cierre el servicio.
 */
public class Vigia extends BroadcastReceiver {

    private static final long CADA_MS = 60_000L;
    public static final String ACCION_RENOTIFICAR = "renotificar";

    @Override
    public void onReceive(Context c, Intent intent) {
        if (ACCION_RENOTIFICAR.equals(intent.getAction())) {
            // Deslizaron la notificación de "grabando" (Android 14+ lo permite):
            // vuelve en el acto. Si el servicio no estaba, se lo levanta.
            if (!Estado.activa(c)) return;
            if (GrabadoraService.corriendo) GrabadoraService.renotificar(c);
            else Reanimar.intentar(c, "notificación descartada");
            return;
        }
        Reanimar.intentar(c, intent.getBooleanExtra("pronto", false) ? "se había cortado" : "vigía");
    }

    private static PendingIntent pi(Context c, boolean pronto) {
        Intent i = new Intent(c, Vigia.class).putExtra("pronto", pronto);
        return PendingIntent.getBroadcast(c, pronto ? 1 : 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    public static void programar(Context c) {
        if (!Estado.activa(c)) return;
        alarma(c, CADA_MS, pi(c, false));
        VigiaJob.programar(c);
    }

    public static void pronto(Context c, long ms) {
        alarma(c, ms, pi(c, true));
    }

    private static void alarma(Context c, long ms, PendingIntent pi) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        long cuando = SystemClock.elapsedRealtime() + ms;
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, cuando, pi);
            } else {
                am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, cuando, pi);
            }
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, cuando, pi);
        }
    }

    public static void cancelar(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        am.cancel(pi(c, false));
        am.cancel(pi(c, true));
        VigiaJob.cancelar(c);
    }
}
