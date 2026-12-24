package com.grabadora.app.nucleo;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.util.Log;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

/**
 * Reproduce una grabación entera como si fuera un solo audio: las partes una
 * detrás de la otra, con una sola línea de tiempo para saltar a cualquier punto.
 *
 * Es nativo porque el servidor local de Capacitor no sabe servir un pedazo del
 * medio de un archivo (ignora el inicio del rango que pide el navegador), y sin
 * eso no se puede saltar dentro del audio.
 *
 * Corre en el proceso de la interfaz. Una sola grabación a la vez.
 */
public final class Reproductor {

    private static final String TAG = "Grabadora";

    private Reproductor() {}

    private static MediaPlayer mp;
    private static String id;
    private static File[] partes = new File[0];
    private static long[] inicios = new long[0]; // dónde empieza cada parte en la línea de tiempo
    private static long total;
    private static int actual;
    private static boolean terminado;
    // Lo que se pidió: que suene o no. No alcanza con mirar isPlaying(): entre una
    // parte y la siguiente da false un instante, y la pantalla creía que se paró.
    private static boolean debeSonar;
    private static long offsetMs; // dónde arrancó, dentro de la parte actual
    private static FileInputStream entrada;

    /* ---------- duraciones exactas ---------- */

    // Contar los cuadros ADTS da la duración exacta (cada uno son 1024 muestras).
    // Se recuerda por archivo hasta dónde se contó: la parte que está creciendo
    // sigue desde ahí en vez de releerse entera. Tiene su propio candado para
    // no frenar al reproductor mientras cuenta.
    private static final Map<String, long[]> cache = new HashMap<>(); // ruta -> {bytes contados, cuadros}

    public static long duracionMs(File f) {
        String ruta = f.getAbsolutePath();
        long largo = f.length();
        long desde = 0;
        long cuadros = 0;
        synchronized (cache) {
            long[] c = cache.get(ruta);
            if (c != null && c[0] <= largo) {
                if (c[0] == largo) return aMs(c[1]);
                desde = c[0];
                cuadros = c[1];
            }
        }
        long pos = desde;
        try (FileInputStream fin = new FileInputStream(f)) {
            fin.getChannel().position(desde);
            InputStream in = new BufferedInputStream(fin, 256 * 1024);
            byte[] h = new byte[7];
            while (leer(in, h) == 7) {
                if ((h[0] & 0xFF) != 0xFF || (h[1] & 0xF0) != 0xF0) break; // no es una cabecera: fin útil
                int n = ((h[3] & 0x03) << 11) | ((h[4] & 0xFF) << 3) | ((h[5] & 0xE0) >> 5);
                if (n < 7) break;
                long saltar = n - 7;
                while (saltar > 0) {
                    long s = in.skip(saltar);
                    if (s <= 0) break;
                    saltar -= s;
                }
                if (saltar > 0) break; // el último cuadro quedó cortado: se cuenta la próxima
                cuadros++;
                pos += n;
            }
        } catch (Exception e) {
            Log.w(TAG, "duración", e);
        }
        synchronized (cache) {
            cache.put(ruta, new long[] { pos, cuadros });
        }
        return aMs(cuadros);
    }

    private static long aMs(long cuadros) {
        return cuadros * 1024L * 1000L / GrabadoraService.FRECUENCIA;
    }

    private static int leer(InputStream in, byte[] b) throws Exception {
        int n = 0;
        while (n < b.length) {
            int r = in.read(b, n, b.length - n);
            if (r < 0) break;
            n += r;
        }
        return n;
    }

    public static File[] partesDe(Context c, String id) {
        File[] fs = Estado.carpeta(c, id).listFiles((d, n) -> n.startsWith("parte-") && n.endsWith(".aac"));
        if (fs == null) return new File[0];
        Arrays.sort(fs, (a, b) -> a.getName().compareTo(b.getName()));
        return fs;
    }

    /* ---------- reproducir ---------- */

    private static void cargar(Context c, String nuevo) {
        id = nuevo;
        File[] todas = partesDe(c, nuevo);
        int n = 0;
        // Sin las que no llegaron a tener ni un cuadro: no se pueden abrir y cortaban todo ahí.
        for (File f : todas) if (duracionMs(f) > 0) todas[n++] = f;
        partes = Arrays.copyOf(todas, n);
        inicios = new long[n];
        total = 0;
        for (int i = 0; i < n; i++) {
            inicios[i] = total;
            total += duracionMs(partes[i]);
        }
    }

    /**
     * Abre una parte desde un punto. No usa seekTo: en ADTS cada cuadro es
     * independiente, así que se le da al reproductor el archivo a partir del byte
     * donde empieza el cuadro buscado. Es exacto (32 ms) y no depende de que
     * Android sepa saltar dentro de un .aac, que en algunos teléfonos se cuelga.
     */
    private static void abrir(int idx, long desdeMs, boolean sonar) throws Exception {
        soltar();
        actual = idx;
        terminado = false;
        File f = partes[idx];
        long[] punto = cuadroEn(f, desdeMs); // { byte, ms reales }
        offsetMs = punto[1];
        entrada = new FileInputStream(f);
        mp = new MediaPlayer();
        mp.setAudioAttributes(ATRIBUTOS);
        mp.setDataSource(entrada.getFD(), punto[0], Math.max(1, f.length() - punto[0]));
        mp.prepare();
        mp.setOnCompletionListener(m -> {
            synchronized (Reproductor.class) {
                if (m != mp) return; // un reproductor viejo
                try {
                    if (actual + 1 < partes.length) abrir(actual + 1, 0, debeSonar);
                    else terminar();
                } catch (Exception e) {
                    Log.w(TAG, "siguiente parte", e);
                    terminar();
                }
            }
        });
        mp.setOnErrorListener((m, que, extra) -> {
            Log.w(TAG, "error del reproductor " + que + "/" + extra);
            synchronized (Reproductor.class) {
                if (m == mp) terminar();
            }
            return true;
        });
        debeSonar = sonar;
        if (sonar) mp.start();
    }

    private static void terminar() {
        terminado = true;
        debeSonar = false;
        soltarFoco();
    }

    /* ---------- no sonar encima de otra app ---------- */

    private static final AudioAttributes ATRIBUTOS = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
        .build();
    private static AudioManager audio;
    private static AudioFocusRequest foco;

    /** Frena la música que esté sonando; y si después otra app toma el audio (o llaman), se pausa esto. */
    private static void pedirFoco(Context c) {
        if (Build.VERSION.SDK_INT < 26 || foco != null) return;
        audio = (AudioManager) c.getApplicationContext().getSystemService(Context.AUDIO_SERVICE);
        AudioFocusRequest pedido = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(ATRIBUTOS)
            .setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(cambio -> {
                if (cambio < 0) pausar();
            })
            .build();
        if (audio.requestAudioFocus(pedido) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) foco = pedido;
    }

    private static void soltarFoco() {
        if (foco == null) return;
        audio.abandonAudioFocusRequest(foco);
        foco = null;
    }

    /** El byte donde empieza el cuadro que contiene `ms`, y en qué ms empieza ese cuadro. */
    private static long[] cuadroEn(File f, long ms) {
        if (ms <= 0) return new long[] { 0, 0 };
        long buscado = ms * GrabadoraService.FRECUENCIA / (1024L * 1000L); // número de cuadro
        long pos = 0;
        long cuadros = 0;
        try (InputStream in = new BufferedInputStream(new FileInputStream(f), 256 * 1024)) {
            byte[] h = new byte[7];
            while (cuadros < buscado && leer(in, h) == 7) {
                if ((h[0] & 0xFF) != 0xFF || (h[1] & 0xF0) != 0xF0) break;
                int largo = ((h[3] & 0x03) << 11) | ((h[4] & 0xFF) << 3) | ((h[5] & 0xE0) >> 5);
                if (largo < 7) break;
                long saltar = largo - 7;
                while (saltar > 0) {
                    long sk = in.skip(saltar);
                    if (sk <= 0) break;
                    saltar -= sk;
                }
                if (saltar > 0) break;
                pos += largo;
                cuadros++;
            }
        } catch (Exception e) {
            Log.w(TAG, "buscar cuadro", e);
        }
        return new long[] { pos, cuadros * 1024L * 1000L / GrabadoraService.FRECUENCIA };
    }

    private static void soltar() {
        if (mp != null) {
            try {
                mp.release();
            } catch (Exception ignorada) {
            }
            mp = null;
        }
        if (entrada != null) {
            try {
                entrada.close();
            } catch (Exception ignorada) {
            }
            entrada = null;
        }
        offsetMs = 0;
    }

    /** Ir a un punto de la línea de tiempo (y reproducir si `sonar`). */
    public static synchronized void ir(Context c, String nuevo, long ms, boolean sonar) throws Exception {
        // La grabación en curso crece: se vuelve a cargar cada vez.
        cargar(c, nuevo);
        if (partes.length == 0) throw new IllegalStateException("La grabación no tiene audio todavía");
        ms = Math.max(0, Math.min(ms, Math.max(0, total - 500)));
        int idx = 0;
        while (idx + 1 < partes.length && inicios[idx + 1] <= ms) idx++;
        if (sonar) pedirFoco(c);
        else soltarFoco();
        abrir(idx, ms - inicios[idx], sonar);
    }

    public static synchronized void pausar() {
        debeSonar = false;
        if (mp != null && mp.isPlaying()) mp.pause();
        soltarFoco();
    }

    public static synchronized void seguir(Context c) throws Exception {
        if (mp == null) return;
        if (terminado) {
            ir(c, id, 0, true);
            return;
        }
        pedirFoco(c);
        debeSonar = true;
        mp.start();
    }

    public static synchronized void cerrar() {
        soltar();
        soltarFoco();
        id = null;
        terminado = false;
        debeSonar = false;
    }

    /** Si esta grabación es la que está cargada, se suelta (para poder borrarla). */
    public static synchronized void olvidar(String cual) {
        if (cual != null && cual.equals(id)) cerrar();
    }

    public static synchronized Map<String, Object> estado() {
        Map<String, Object> r = new HashMap<>();
        r.put("id", id);
        boolean sonando = mp != null && !terminado && debeSonar;
        r.put("sonando", sonando);
        long pos = 0;
        if (mp != null) {
            try {
                pos = terminado ? total : inicios[actual] + offsetMs + mp.getCurrentPosition();
            } catch (Exception ignorada) {
            }
        }
        r.put("posicionMs", Math.min(pos, total));
        r.put("duracionMs", total);
        return r;
    }
}
