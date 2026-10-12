package com.grabadora.app.nucleo;

import android.app.Activity;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.core.content.ContextCompat;

/**
 * Una pantalla transparente que aparece un segundo. Mientras está a la vista,
 * la app cuenta como "en uso" y Android le deja abrir el micrófono; arranca el
 * servicio con ese permiso y se va. Funciona también sobre la pantalla de
 * bloqueo y antes del primer desbloqueo.
 */
public class Lanzador extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        overridePendingTransition(0, 0);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (Estado.activa(this)) {
            String motivo = getIntent().getStringExtra(GrabadoraService.EXTRA_MOTIVO);
            Intent i = new Intent(this, GrabadoraService.class)
                .putExtra(GrabadoraService.EXTRA_FRENTE, true)
                .putExtra(GrabadoraService.EXTRA_MOTIVO, motivo != null ? motivo : "lanzador");
            try {
                ContextCompat.startForegroundService(this, i);
            } catch (Exception ignorada) {
                // el servicio deja su propio aviso
            }
        }
        // Un momento a la vista para que el servicio alcance a pasar al frente.
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            finish();
            overridePendingTransition(0, 0);
        }, 1_200);
    }
}
