package com.grabadora.app.nucleo;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.HandlerThread;
import android.provider.Settings;
import android.view.accessibility.AccessibilityEvent;

/**
 * Un servicio de accesibilidad que no mira nada. Lo que importa es que Android
 * mantiene vivos estos servicios siempre y los levanta solo al encender, así
 * que es el vigía más fuerte que hay.
 *
 * Corre en el proceso de la interfaz, no en el del grabador: si matan el
 * proceso del grabador, el guardián sigue vivo y cada 10 segundos le golpea la
 * puerta (Canal "vigilar"). Golpear la puerta ya revive el proceso, y adentro
 * Reanimar hace el resto.
 *
 * Tenerlo prendido, además, deja a la app abrir pantallas desde atrás (el
 * Lanzador) y oír el micrófono durante una llamada con la fuente
 * VOICE_RECOGNITION (ver GrabadoraService).
 */
public class Guardian extends AccessibilityService {

    private HandlerThread hilo;
    private Handler h;
    private final Runnable ronda = new Runnable() {
        @Override
        public void run() {
            try {
                Canal.llamar(Guardian.this, "vigilar");
            } catch (Exception ignorada) {
                // el proceso del grabador estaba arrancando: la próxima vuelta
            }
            h.postDelayed(this, 10_000);
        }
    };

    /** Si el usuario lo tiene prendido. Sirve desde cualquier proceso. */
    public static boolean prendido(Context c) {
        String prendidos = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (prendidos == null) return false;
        ComponentName yo = new ComponentName(c, Guardian.class);
        for (String s : prendidos.split(":")) {
            if (yo.equals(ComponentName.unflattenFromString(s))) return true;
        }
        return false;
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        if (hilo == null) {
            // En otro hilo: la llamada espera si el proceso del grabador está arrancando.
            hilo = new HandlerThread("guardian");
            hilo.start();
            h = new Handler(hilo.getLooper());
        }
        h.removeCallbacks(ronda);
        h.post(ronda);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        // nada
    }

    @Override
    public void onInterrupt() {
        // nada
    }

    @Override
    public void onDestroy() {
        if (hilo != null) hilo.quitSafely();
        super.onDestroy();
    }
}
