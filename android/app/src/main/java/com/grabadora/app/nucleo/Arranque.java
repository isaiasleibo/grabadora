package com.grabadora.app.nucleo;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Al encender el teléfono (antes y después del PIN) y al actualizar la app: si estaba grabando, retoma. */
public class Arranque extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (a == null) return;
        String motivo = a.contains("REPLACED") ? "la app se actualizó"
            : a.contains("LOCKED_BOOT") ? "el teléfono se encendió (bloqueado)"
            : "el teléfono se encendió";
        Reanimar.intentar(c, motivo);
    }
}
