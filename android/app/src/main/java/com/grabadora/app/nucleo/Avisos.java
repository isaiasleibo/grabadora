package com.grabadora.app.nucleo;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import com.grabadora.app.MainActivity;
import com.grabadora.app.R;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Las notificaciones: la fija de "grabando" y la alarma de "se frenó, tocá para retomar". */
public final class Avisos {

    public static final String CANAL_GRABANDO = "grabando";
    public static final String CANAL_ALERTA = "alerta";
    public static final int ID_GRABANDO = 1;
    public static final int ID_ALERTA = 2;
    public static final String CANAL_ENTRADA = "entrada";
    public static final int ID_ENTRADA = 3;

    private Avisos() {}

    public static void canales(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel g = new NotificationChannel(CANAL_GRABANDO, "Grabación en curso", NotificationManager.IMPORTANCE_LOW);
        g.setDescription("Fija mientras se graba. Android exige que esté para dejar usar el micrófono.");
        g.setShowBadge(false);
        nm.createNotificationChannel(g);
        NotificationChannel a = new NotificationChannel(CANAL_ALERTA, "La grabación se frenó", NotificationManager.IMPORTANCE_HIGH);
        a.setDescription("Avisa si Android no deja retomar la grabación sola y hace falta un toque.");
        a.enableVibration(true);
        nm.createNotificationChannel(a);
        NotificationChannel e = new NotificationChannel(CANAL_ENTRADA, "Entrada de sonido", NotificationManager.IMPORTANCE_LOW);
        e.setDescription("Fija mientras se graba: por dónde está entrando el sonido.");
        e.setShowBadge(false);
        nm.createNotificationChannel(e);
    }

    private static PendingIntent abrirApp(Context c) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent retomar(Context c) {
        Intent i = new Intent(c, Lanzador.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(GrabadoraService.EXTRA_MOTIVO, "toque en el aviso");
        return PendingIntent.getActivity(c, 1, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Lo que Android dispara si deslizan la notificación: Vigia la vuelve a poner al instante. */
    private static PendingIntent alDescartar(Context c) {
        Intent i = new Intent(c, Vigia.class).setAction(Vigia.ACCION_RENOTIFICAR);
        return PendingIntent.getBroadcast(c, 3, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Si se ve la fija de "grabando": no, si se apagaron las notificaciones de la app o ese canal. */
    public static boolean visibles(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (!nm.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel canal = nm.getNotificationChannel(CANAL_GRABANDO);
            if (canal != null && canal.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    static Notification grabando(Context c, String problema) {
        if (Estado.pausada(c)) return enPausa(c, problema);
        long inicio = Estado.inicio(c);
        String desde = new SimpleDateFormat("d/M HH:mm", Locale.US).format(new Date(inicio));
        String texto = problema != null ? problema : "Desde el " + desde + ". Sigue hasta que la detengas en la app.";
        return new NotificationCompat.Builder(c, CANAL_GRABANDO)
            .setSmallIcon(R.drawable.ic_stat_grabando)
            .setContentTitle(problema != null ? "Grabando · atención" : "Grabando")
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            // El cronómetro cuenta lo grabado: las pausas no suman.
            .setWhen(inicio + Estado.pausadoMs(c))
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(abrirApp(c))
            .setDeleteIntent(alDescartar(c))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }

    /** La misma notificación fija, mientras la grabación está en pausa. Sin botones: se reanuda en la app. */
    private static Notification enPausa(Context c, String problema) {
        String desde = new SimpleDateFormat("HH:mm", Locale.US).format(new Date(Estado.pausaDesde(c)));
        String texto = problema != null ? problema : "En pausa desde las " + desde + ". Reanudala desde la app.";
        return new NotificationCompat.Builder(c, CANAL_GRABANDO)
            .setSmallIcon(R.drawable.ic_stat_pausa)
            .setContentTitle(problema != null ? "Grabación en pausa · atención" : "Grabación en pausa")
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setShowWhen(false)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(abrirApp(c))
            .setDeleteIntent(alDescartar(c))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }

    /** Mientras Android no deja abrir el micrófono: el servicio queda vivo esperando. */
    static Notification esperando(Context c) {
        return new NotificationCompat.Builder(c, CANAL_GRABANDO)
            .setSmallIcon(R.drawable.ic_stat_grabando)
            .setContentTitle("Retomando la grabación…")
            .setContentText("Tocá acá si no retoma sola en unos segundos.")
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(retomar(c))
            .setDeleteIntent(alDescartar(c))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .build();
    }

    /**
     * El último recurso: si Android no deja retomar solo, una notificación que
     * suena y se toca. Con el permiso de pantalla completa, además, se abre sola
     * (como una alarma) si la pantalla está apagada.
     */
    public static void alertaRetomar(Context c) {
        if (!Estado.activa(c) || !Estado.aviso(c, Estado.AVISO_ALERTA)) return;
        canales(c);
        PendingIntent pi = retomar(c);
        Notification n = new NotificationCompat.Builder(c, CANAL_ALERTA)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setContentTitle("La grabación está frenada")
            .setContentText("Tocá para retomarla.")
            .setOngoing(true)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .build();
        try {
            c.getSystemService(NotificationManager.class).notify(ID_ALERTA, n);
        } catch (SecurityException sinPermiso) {
            // sin permiso de notificaciones no hay más que hacer
        }
    }

    /** La notificación aparte con la entrada de sonido. Fija; si la deslizan, vuelve (como la de grabando). */
    static Notification entrada(Context c, String nombre) {
        return new NotificationCompat.Builder(c, CANAL_ENTRADA)
            .setSmallIcon(R.drawable.ic_stat_grabando)
            .setContentTitle("Entrada de sonido")
            .setContentText(nombre)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setContentIntent(abrirApp(c))
            .setDeleteIntent(alDescartar(c))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    static void mostrarEntrada(Context c, String nombre) {
        if (nombre == null || !Estado.aviso(c, Estado.AVISO_ENTRADA)) return;
        try {
            canales(c);
            c.getSystemService(NotificationManager.class).notify(ID_ENTRADA, entrada(c, nombre));
        } catch (SecurityException sinPermiso) {
            // sin permiso de notificaciones
        }
    }

    static void quitarEntrada(Context c) {
        c.getSystemService(NotificationManager.class).cancel(ID_ENTRADA);
    }

    static void quitarAlerta(Context c) {
        c.getSystemService(NotificationManager.class).cancel(ID_ALERTA);
    }
}
