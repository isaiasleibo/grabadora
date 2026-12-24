package com.grabadora.app.nucleo;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Lo que tiene que sobrevivir a todo: si hay que estar grabando, desde cuándo,
 * y dónde van los archivos.
 *
 * Vive en el almacenamiento "de dispositivo" (device protected) y no en el
 * común: ese se puede leer recién encendido el teléfono, antes de poner el PIN.
 * Así la grabación retoma sin esperar a que alguien desbloquee.
 *
 * La regla de oro: `activa` solo la pone en falso el botón de detener.
 */
public final class Estado {

    private static final String TAG = "Grabadora";

    private Estado() {}

    public static Context de(Context c) {
        Context app = c.getApplicationContext() != null ? c.getApplicationContext() : c;
        return app.createDeviceProtectedStorageContext();
    }

    private static SharedPreferences p(Context c) {
        return de(c).getSharedPreferences("estado", Context.MODE_PRIVATE);
    }

    /* ---------- la llave ---------- */

    public static boolean activa(Context c) {
        return p(c).getBoolean("activa", false);
    }

    public static String id(Context c) {
        return p(c).getString("id", null);
    }

    /** Cuándo se tocó Grabar (hora de reloj, en ms). */
    public static long inicio(Context c) {
        return p(c).getLong("inicio", 0);
    }

    /** Empieza una grabación nueva. `commit`, no `apply`: tiene que estar en disco ya. */
    public static String nueva(Context c) {
        long ahora = System.currentTimeMillis();
        String id = new SimpleDateFormat("yyyy-MM-dd_HH-mm-ss", Locale.US).format(new Date(ahora));
        File carpeta = carpeta(c, id);
        carpeta.mkdirs();
        try {
            JSONObject meta = new JSONObject().put("id", id).put("inicio", ahora);
            escribir(new File(carpeta, "meta.json"), meta.toString());
        } catch (Exception e) {
            Log.e(TAG, "meta", e);
        }
        p(c).edit()
            .putBoolean("activa", true)
            .putString("id", id)
            .putLong("inicio", ahora)
            .putLong("latido", ahora)
            .putBoolean("sinEmpezar", true)
            .putBoolean("pausada", false)
            .putLong("pausadoMs", 0)
            .commit();
        return id;
    }

    /* ---------- qué avisos se quieren ver (Ajustes) ---------- */

    public static final String AVISO_ENTRADA = "entrada"; // la fija con la entrada de sonido
    public static final String AVISO_ALERTA = "alerta"; // "la grabación está frenada"

    public static boolean aviso(Context c, String cual) {
        return p(c).getBoolean("aviso-" + cual, true);
    }

    static void aviso(Context c, String cual, boolean si) {
        p(c).edit().putBoolean("aviso-" + cual, si).commit();
    }

    /* ---------- la pausa ---------- */

    /**
     * En pausa el servicio sigue vivo y con el micrófono abierto (así todo el
     * blindaje sigue andando y reanudar es instantáneo), pero no se escribe nada.
     * Solo se pausa y se reanuda desde la app.
     */
    public static boolean pausada(Context c) {
        return p(c).getBoolean("pausada", false);
    }

    /** Desde cuándo está en pausa (hora de reloj, en ms), o 0. */
    public static long pausaDesde(Context c) {
        return pausada(c) ? p(c).getLong("pausaDesde", 0) : 0;
    }

    /** Cuánto estuvo en pausa en total, sin contar la pausa en curso. */
    public static long pausadoMs(Context c) {
        return p(c).getLong("pausadoMs", 0);
    }

    static void pausar(Context c) {
        if (!activa(c) || pausada(c)) return;
        p(c).edit().putBoolean("pausada", true).putLong("pausaDesde", System.currentTimeMillis()).commit();
        evento(c, id(c), "pausa", null, 0);
    }

    static void reanudar(Context c) {
        if (!pausada(c)) return;
        long duro = Math.max(0, System.currentTimeMillis() - pausaDesde(c));
        p(c).edit().putBoolean("pausada", false).putLong("pausadoMs", pausadoMs(c) + duro).commit();
        evento(c, id(c), "reanudada", null, 0);
    }

    /** Solo desde el botón de detener. */
    public static void terminar(Context c) {
        String id = id(c);
        p(c).edit().putBoolean("activa", false).putBoolean("pausada", false).commit();
        if (id == null) return;
        try {
            File f = new File(carpeta(c, id), "meta.json");
            JSONObject meta = f.exists() ? new JSONObject(leer(f)) : new JSONObject().put("id", id);
            meta.put("fin", System.currentTimeMillis());
            escribir(f, meta.toString());
        } catch (Exception e) {
            Log.e(TAG, "meta", e);
        }
    }

    /** La primera vez que arranca el servicio en esta grabación devuelve true, y nunca más. */
    static boolean primeraVez(Context c) {
        boolean r = p(c).getBoolean("sinEmpezar", false);
        if (r) p(c).edit().putBoolean("sinEmpezar", false).commit();
        return r;
    }

    /** La última vez que se supo que estaba grabando. Sirve para medir el hueco tras un corte. */
    static void latido(Context c) {
        p(c).edit().putLong("latido", System.currentTimeMillis()).apply();
    }

    static long ultimoLatido(Context c) {
        return p(c).getLong("latido", 0);
    }

    /** La entrada de audio elegida (clave de Entradas), o "auto". Queda para las próximas grabaciones. */
    public static String entrada(Context c) {
        return p(c).getString("entrada", Entradas.AUTO);
    }

    static void entrada(Context c, String clave) {
        p(c).edit().putString("entrada", clave == null || clave.isEmpty() ? Entradas.AUTO : clave).commit();
    }

    /* ---------- los archivos ---------- */

    public static File raiz(Context c) {
        return new File(de(c).getFilesDir(), "grabaciones");
    }

    public static File carpeta(Context c, String id) {
        return new File(raiz(c), id);
    }

    /**
     * El próximo archivo de la grabación. Cada arranque del motor y cada media
     * hora empiezan uno nuevo; nunca se pisa uno que ya existe.
     */
    static File nuevaParte(Context c, String id) {
        File carpeta = carpeta(c, id);
        carpeta.mkdirs();
        int n = 1;
        File[] hay = carpeta.listFiles((d, nombre) -> nombre.startsWith("parte-") && nombre.endsWith(".aac"));
        if (hay != null) {
            for (File f : hay) {
                try {
                    n = Math.max(n, Integer.parseInt(f.getName().substring(6, f.getName().length() - 4)) + 1);
                } catch (NumberFormatException ignorada) {
                    // un archivo con otro nombre: no cuenta
                }
            }
        }
        return new File(carpeta, String.format(Locale.US, "parte-%04d.aac", n));
    }

    /** Una línea en `eventos.jsonl`: cuándo empezó, cuándo se cortó y retomó, errores. */
    public static void evento(Context c, String id, String tipo, String detalle, long huecoMs) {
        if (id == null) return;
        try {
            JSONObject e = new JSONObject().put("t", System.currentTimeMillis()).put("tipo", tipo);
            if (detalle != null) e.put("detalle", detalle);
            if (huecoMs > 0) e.put("huecoMs", huecoMs);
            File carpeta = carpeta(c, id);
            carpeta.mkdirs();
            try (FileOutputStream out = new FileOutputStream(new File(carpeta, "eventos.jsonl"), true)) {
                out.write((e.toString() + "\n").getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
        } catch (Exception e) {
            Log.e(TAG, "evento", e);
        }
    }

    static String leer(File f) throws Exception {
        return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
    }

    /** Escribe en uno temporal y lo renombra: un corte de luz no deja un archivo a medias. */
    static void escribir(File f, String texto) throws Exception {
        File tmp = new File(f.getParentFile(), f.getName() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(texto.getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        if (!tmp.renameTo(f)) throw new IllegalStateException("no se pudo renombrar " + tmp);
    }
}
