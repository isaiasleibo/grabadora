package com.grabadora.app;

import android.app.Application;

import com.grabadora.app.nucleo.Estado;
import com.grabadora.app.nucleo.Vigia;

/**
 * Si la app se cae por cualquier error, antes de morir deja programada una
 * alarma que la relanza a los 3 segundos (si estaba grabando).
 */
public class App extends Application {

    @Override
    public void onCreate() {
        super.onCreate();
        Thread.UncaughtExceptionHandler anterior = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((hilo, error) -> {
            try {
                if (Estado.activa(this)) Vigia.pronto(this, 3_000);
            } catch (Throwable ignorada) {
                // no empeorar la caída
            }
            if (anterior != null) anterior.uncaughtException(hilo, error);
        });
    }
}
