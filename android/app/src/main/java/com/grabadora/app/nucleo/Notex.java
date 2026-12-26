package com.grabadora.app.nucleo;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Subir grabaciones a NoteX (notexapp.com) y mantenerlas sincronizadas.
 *
 * Con la API key de la cuenta se puede: listar las notas (para saber el
 * nombre que tiene cada una y si sigue existiendo) y crear una nota a partir
 * de un archivo de audio. Editar una nota (por ejemplo, el nombre) NO: esos
 * endpoints piden la sesión de la app de NoteX y rechazan la key.
 *
 * Subir es: unir las partes en un .m4a (sin recodificar), pedir una URL de
 * subida, mandar el archivo ahí, y pedirle a NoteX que cree la nota. NoteX la
 * procesa en segundo plano (transcribe, resume, le pone título); se consulta
 * la tarea hasta que termina y queda anotado el id de la nota.
 *
 * El estado de cada grabación vive en `notex.json`, en su carpeta. La key, en
 * las preferencias privadas de la app (da acceso total a la cuenta de NoteX).
 *
 * Corre en el proceso de la interfaz.
 */
public final class Notex {

    private static final String TAG = "Grabadora";
    private static final String BASE = "https://api.notexapp.com";

    private Notex() {}

    private static final ExecutorService subidas = Executors.newSingleThreadExecutor();
    private static final ScheduledExecutorService consultas = Executors.newSingleThreadScheduledExecutor();
    private static boolean consultando = false;

    /** Cuánto lleva cada subida en curso (0 a 1), por id de grabación. */
    private static final Map<String, Double> progreso = new ConcurrentHashMap<>();

    /* ---------- la key ---------- */

    /** Conectar, desconectar y guardar lo sincronizado, de a uno. */
    private static final Object CUENTA = new Object();

    private static SharedPreferences p(Context c) {
        return c.getApplicationContext().getSharedPreferences("notex", Context.MODE_PRIVATE);
    }

    static String key(Context c) {
        return p(c).getString("key", null);
    }

    public static String cuenta(Context c) {
        return p(c).getString("cuenta", null);
    }

    /** Prueba la key contra NoteX y, si anda, la guarda. Devuelve el nombre de la cuenta. */
    public static String conectar(Context c, String key) throws Exception {
        key = key == null ? "" : key.trim();
        if (key.isEmpty()) throw new IllegalArgumentException("Falta la key");
        JSONObject r = pedir("GET", "/v1/user/profile", key, null);
        JSONObject d = r.optJSONObject("data");
        String nombre = d != null ? d.optString("name", d.optString("email", "tu cuenta")) : "tu cuenta";
        synchronized (CUENTA) {
            if (!key.equals(key(c))) archivoNotas(c).delete();
            p(c).edit().putString("key", key).putString("cuenta", nombre).commit();
        }
        retomar(c); // si quedó algo procesándose de antes de desconectar
        return nombre;
    }

    public static void desconectar(Context c) {
        synchronized (CUENTA) {
            p(c).edit().clear().commit();
            archivoNotas(c).delete(); // las notas de esa cuenta
        }
    }

    /* ---------- el estado de cada grabación ---------- */

    private static File archivoEstado(Context c, String id) {
        return new File(Estado.carpeta(c, id), "notex.json");
    }

    /** El estado guardado (o null si nunca se subió), con el progreso si está subiendo. */
    public static JSONObject estado(Context c, String id) {
        File f = archivoEstado(c, id);
        if (!f.exists()) return null;
        try {
            JSONObject e = new JSONObject(Estado.leer(f));
            Double pr = progreso.get(id);
            if (pr != null) e.put("progreso", pr);
            return e;
        } catch (Exception e) {
            return null;
        }
    }

    private static synchronized void guardar(Context c, String id, JSONObject e) {
        try {
            Estado.escribir(archivoEstado(c, id), e.toString());
        } catch (Exception ex) {
            Log.e(TAG, "notex.json", ex);
        }
    }

    private static JSONObject nuevo(String estado) throws Exception {
        return new JSONObject().put("estado", estado).put("cambio", System.currentTimeMillis());
    }

    /**
     * Al abrir la app: una subida que quedó a medias (se cerró la app) se marca
     * como error para reintentar, y las que NoteX estaba procesando se siguen
     * consultando.
     */
    public static void retomar(Context c) {
        File[] carpetas = Estado.raiz(c).listFiles(File::isDirectory);
        if (carpetas == null) return;
        for (File carpeta : carpetas) {
            JSONObject e = estado(c, carpeta.getName());
            if (e == null) continue;
            String est = e.optString("estado");
            if (("preparando".equals(est) || "subiendo".equals(est)) && !progreso.containsKey(carpeta.getName())) {
                try {
                    e.put("estado", "error").put("error", "La subida se cortó (se cerró la app). Reintentala.");
                    e.remove("progreso");
                    guardar(c, carpeta.getName(), e);
                } catch (Exception ignorada) {
                }
            }
            if ("procesando".equals(est) && key(c) != null) seguirConsultando(c);
        }
    }

    /* ---------- subir ---------- */

    public static void subir(Context c, String id) throws Exception {
        if (key(c) == null) throw new IllegalStateException("Primero conectá NoteX con tu API key");
        if (Estado.activa(c) && id.equals(Estado.id(c))) throw new IllegalStateException("Se puede subir cuando la grabación termine");
        JSONObject e = estado(c, id);
        if (e != null && progreso.containsKey(id)) return; // ya se está subiendo
        guardar(c, id, nuevo("preparando"));
        progreso.put(id, 0.0);
        Context app = c.getApplicationContext();
        subidas.execute(() -> subirYa(app, id));
    }

    private static void subirYa(Context c, String id) {
        File m4a = null;
        try {
            // 1. Las partes en un solo .m4a.
            m4a = unirEnM4a(c, id);

            // 2. Dónde subirlo.
            String nombre = "grabacion-" + id + ".m4a";
            JSONObject pre = pedir("GET", "/v1/presigned-url?file_name=" + URLEncoder.encode(nombre, "UTF-8"), key(c), null)
                .getJSONObject("data");
            String destino = pre.optString("presigned_url", pre.optString("upload_url", ""));
            String archivoNotex = pre.optString("full_path", pre.optString("file_url", ""));
            if (destino.isEmpty() || archivoNotex.isEmpty()) throw new IllegalStateException("NoteX no dio dónde subir el archivo");

            // 3. El archivo, directo al almacenamiento de NoteX (sin la key).
            JSONObject e = nuevo("subiendo");
            guardar(c, id, e);
            mandarArchivo(destino, m4a, pre.optJSONObject("headers"), id);

            // 4. Que NoteX cree la nota.
            JSONObject cuerpo = new JSONObject()
                .put("file_url", archivoNotex)
                .put("language_hints", new JSONArray().put("es"));
            JSONObject r = pedir("POST", "/v9/create/note", key(c), cuerpo);
            String tarea = r.getJSONObject("data").getString("task_id");

            progreso.remove(id);
            guardar(c, id, nuevo("procesando").put("tarea", tarea).put("subida", System.currentTimeMillis()));
            seguirConsultando(c);
        } catch (Exception ex) {
            Log.w(TAG, "subir a NoteX", ex);
            progreso.remove(id);
            try {
                guardar(c, id, nuevo("error").put("error", mensaje(ex)));
            } catch (Exception ignorada) {
            }
        } finally {
            if (m4a != null) m4a.delete();
        }
    }

    /**
     * Junta las partes .aac (ADTS) en un .m4a. No recodifica: copia los mismos
     * cuadros AAC a otro contenedor, corriendo los tiempos de cada parte para
     * que queden una detrás de la otra.
     */
    static File unirEnM4a(Context c, String id) throws Exception {
        File[] partes = Reproductor.partesDe(c, id);
        File dir = new File(c.getCacheDir(), "notex");
        dir.mkdirs();
        File salida = new File(dir, "grabacion-" + id + ".m4a");
        salida.delete();
        MediaMuxer mux = new MediaMuxer(salida.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        int pista = -1;
        long base = 0;
        long cuadros = 0;
        ByteBuffer buf = ByteBuffer.allocate(64 * 1024);
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        try {
            for (File parte : partes) {
                if (parte.length() == 0) continue;
                MediaExtractor ex = new MediaExtractor();
                try {
                    ex.setDataSource(parte.getAbsolutePath());
                    if (ex.getTrackCount() == 0) continue;
                    ex.selectTrack(0);
                    if (pista < 0) {
                        MediaFormat f = ex.getTrackFormat(0);
                        pista = mux.addTrack(f);
                        mux.start();
                    }
                    long ultimo = -1;
                    while (true) {
                        int n = ex.readSampleData(buf, 0);
                        if (n < 0) break;
                        long t = ex.getSampleTime();
                        info.set(0, n, base + t, MediaCodec.BUFFER_FLAG_KEY_FRAME);
                        mux.writeSampleData(pista, buf, info);
                        ultimo = t;
                        cuadros++;
                        ex.advance();
                    }
                    if (ultimo >= 0) base += ultimo + 1024L * 1_000_000L / GrabadoraService.FRECUENCIA;
                } finally {
                    ex.release();
                }
            }
            if (pista < 0 || cuadros == 0) throw new IllegalStateException("La grabación no tiene audio");
            mux.stop();
        } finally {
            mux.release();
        }
        return salida;
    }

    private static void mandarArchivo(String destino, File f, JSONObject cabeceras, String id) throws Exception {
        URL url = new URL(destino);
        if (!"https".equalsIgnoreCase(url.getProtocol())) throw new IllegalStateException("NoteX no dio dónde subir el archivo");
        HttpURLConnection h = (HttpURLConnection) url.openConnection();
        h.setInstanceFollowRedirects(false);
        h.setRequestMethod("PUT");
        h.setDoOutput(true);
        h.setConnectTimeout(30_000);
        h.setReadTimeout(120_000);
        h.setFixedLengthStreamingMode(f.length());
        boolean conTipo = false;
        if (cabeceras != null) {
            for (java.util.Iterator<String> it = cabeceras.keys(); it.hasNext(); ) {
                String k = it.next();
                h.setRequestProperty(k, cabeceras.getString(k));
                if (k.equalsIgnoreCase("Content-Type")) conTipo = true;
            }
        }
        if (!conTipo) h.setRequestProperty("Content-Type", "audio/mp4");
        long total = f.length();
        long enviado = 0;
        try (InputStream in = new FileInputStream(f); OutputStream out = h.getOutputStream()) {
            byte[] b = new byte[64 * 1024];
            int n;
            while ((n = in.read(b)) > 0) {
                out.write(b, 0, n);
                enviado += n;
                progreso.put(id, (double) enviado / total);
            }
        }
        int codigo = h.getResponseCode();
        if (codigo < 200 || codigo >= 300) throw new IllegalStateException("No se pudo subir el archivo (" + codigo + ")");
        h.disconnect();
    }

    /* ---------- seguir el procesamiento ---------- */

    private static synchronized void seguirConsultando(Context c) {
        if (consultando) return;
        consultando = true;
        Context app = c.getApplicationContext();
        consultas.schedule(() -> consultar(app), 5, TimeUnit.SECONDS);
    }

    private static void consultar(Context c) {
        if (key(c) == null) { // sin NoteX conectado no se le pregunta nada
            synchronized (Notex.class) {
                consultando = false;
            }
            return;
        }
        boolean quedan = false;
        File[] carpetas = Estado.raiz(c).listFiles(File::isDirectory);
        if (carpetas != null) {
            for (File carpeta : carpetas) {
                String id = carpeta.getName();
                JSONObject e = estado(c, id);
                if (e == null || !"procesando".equals(e.optString("estado"))) continue;
                try {
                    JSONObject r = pedir("GET", "/v1/create/tasks/" + e.getString("tarea") + "/result", key(c), null);
                    String st = r.optString("status").toUpperCase();
                    if ("SUCCESS".equals(st)) {
                        JSONObject d = r.optJSONObject("data");
                        JSONObject listo = nuevo("listo")
                            .put("nota", d != null ? d.optString("note_id") : "")
                            .put("titulo", d != null ? d.optString("title", "") : "")
                            .put("subida", e.optLong("subida"));
                        guardar(c, id, listo);
                    } else if ("FAILURE".equals(st)) {
                        String err = r.optString("error", r.optString("message", "NoteX no pudo procesarla"));
                        guardar(c, id, nuevo("error").put("error", err));
                    } else {
                        quedan = true;
                    }
                } catch (Exception ex) {
                    Log.w(TAG, "tarea NoteX", ex);
                    quedan = true; // sin conexión, por ejemplo: se reintenta
                }
            }
        }
        synchronized (Notex.class) {
            consultando = false;
        }
        if (quedan) seguirConsultando(c);
    }

    /* ---------- sincronizar ---------- */

    /**
     * Trae la lista de notas de NoteX y actualiza el nombre de cada grabación
     * subida (si lo cambiaste en NoteX, acá aparece el nuevo), su enlace, y si
     * todavía existe.
     */
    public static void sincronizar(Context c) throws Exception {
        String k = key(c);
        if (k == null) return;
        Map<String, JSONObject> notas = new HashMap<>();
        String cursor = null;
        for (int pagina = 0; pagina < 20; pagina++) {
            String q = "/v2/user/notes?limit=100&sort_field=createdAt&sort_order=-1"
                + (cursor != null ? "&cursor=" + URLEncoder.encode(cursor, "UTF-8") : "");
            JSONObject r = pedir("GET", q, k, null);
            JSONArray data = r.optJSONArray("data");
            if (data != null) {
                for (int i = 0; i < data.length(); i++) {
                    JSONObject n = data.getJSONObject(i);
                    notas.put(n.optString("note_id"), n);
                }
            }
            JSONObject pag = r.optJSONObject("pagination");
            cursor = pag != null && pag.optBoolean("has_more") ? pag.optString("next_cursor", null) : null;
            if (cursor == null) break;
        }
        // Todas las notas, para mostrar también las que no salieron de esta app.
        JSONArray todas = new JSONArray();
        for (JSONObject n : notas.values()) {
            todas.put(new JSONObject()
                .put("nota", n.optString("note_id"))
                .put("titulo", n.optString("title", ""))
                .put("creada", fecha(n.optString("createdAt")))
                .put("duracionMs", Math.round(n.optDouble("duration", 0) * 1000))
                .put("enlace", n.optString("share_link", ""))
                .put("audio", n.optString("audio_url", "")));
        }
        try {
            synchronized (CUENTA) {
                // Si mientras tanto se cambió de cuenta, esta lista ya no va.
                if (!k.equals(key(c))) return;
                Estado.escribir(archivoNotas(c), todas.toString());
            }
        } catch (Exception ex) {
            Log.w(TAG, "notas de NoteX", ex);
        }

        File[] carpetas = Estado.raiz(c).listFiles(File::isDirectory);
        if (carpetas == null) return;
        for (File carpeta : carpetas) {
            String id = carpeta.getName();
            JSONObject e = estado(c, id);
            String est = e == null ? "" : e.optString("estado");
            // Una que se subió desde acá pero perdió el vínculo (o figuraba con
            // error o borrada): se la reconoce por el nombre del archivo que
            // esta app le pone al subir, y queda vinculada de nuevo.
            if (e == null || "error".equals(est) || "borrada".equals(est)) {
                JSONObject propia = null;
                for (JSONObject n : notas.values()) {
                    if (n.optString("audio_url").endsWith("/grabacion-" + id + ".m4a")) propia = n;
                }
                if (propia != null) {
                    e = nuevo("listo").put("nota", propia.optString("note_id"));
                    est = "listo";
                }
            }
            if (e == null) continue;
            if (!"listo".equals(est) && !"borrada".equals(est)) continue;
            JSONObject n = notas.get(e.optString("nota"));
            if (n == null) {
                if ("listo".equals(est)) guardar(c, id, e.put("estado", "borrada"));
                continue;
            }
            e.put("estado", "listo");
            e.put("titulo", n.optString("title", e.optString("titulo")));
            String enlace = n.optString("share_link", "");
            e.put("enlace", enlace.isEmpty() ? "https://notexapp.com/share/" + e.optString("nota") : enlace);
            e.remove("progreso");
            guardar(c, id, e);
        }
    }

    /**
     * Si la nota se puede abrir por su enlace de compartir. La app de NoteX no
     * tiene un enlace para abrir una nota propia: el de compartir es el único
     * que la abre directo, y solo anda si la nota está compartida (si no,
     * muestra "nota no encontrada"). El endpoint público responde 200 o 403.
     */
    public static boolean compartida(Context c, String id) {
        JSONObject e = estado(c, id);
        if (e == null || e.optString("nota").isEmpty()) return false;
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(BASE + "/v1/note/share/" + e.optString("nota")).openConnection();
            h.setConnectTimeout(10_000);
            h.setReadTimeout(10_000);
            int codigo = h.getResponseCode();
            h.disconnect();
            return codigo == 200;
        } catch (Exception ex) {
            return false;
        }
    }

    private static File archivoNotas(Context c) {
        return new File(c.getFilesDir(), "notex-notas.json");
    }

    /** "2026-10-11T23:06:25.733000" (UTC, sin zona) a milisegundos. */
    private static long fecha(String t) {
        if (t == null || t.length() < 19) return 0;
        try {
            java.text.SimpleDateFormat f = new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", java.util.Locale.US);
            f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
            return f.parse(t.substring(0, 19)).getTime();
        } catch (Exception e) {
            return 0;
        }
    }

    /**
     * Las notas de NoteX que no son de ninguna grabación de este teléfono (de la
     * última sincronización). Las propias se reconocen por el id vinculado o por
     * el nombre del archivo que les pone esta app, así nunca aparecen dos veces.
     */
    public static JSONArray notasAjenas(Context c) {
        JSONArray r = new JSONArray();
        File f = archivoNotas(c);
        if (!f.exists()) return r;
        java.util.Set<String> vinculadas = new java.util.HashSet<>();
        java.util.Set<String> locales = new java.util.HashSet<>();
        File[] carpetas = Estado.raiz(c).listFiles(File::isDirectory);
        if (carpetas != null) {
            for (File carpeta : carpetas) {
                locales.add(carpeta.getName());
                JSONObject e = estado(c, carpeta.getName());
                if (e != null && !e.optString("nota").isEmpty()) vinculadas.add(e.optString("nota"));
            }
        }
        try {
            JSONArray todas = new JSONArray(Estado.leer(f));
            for (int i = 0; i < todas.length(); i++) {
                JSONObject n = todas.getJSONObject(i);
                if (vinculadas.contains(n.optString("nota"))) continue;
                String audio = n.optString("audio");
                String archivo = audio.substring(audio.lastIndexOf('/') + 1);
                if (archivo.startsWith("grabacion-") && archivo.endsWith(".m4a")
                    && locales.contains(archivo.substring(10, archivo.length() - 4))) continue;
                r.put(n);
            }
        } catch (Exception e) {
            Log.w(TAG, "notas de NoteX", e);
        }
        return r;
    }

    /** Si una nota cualquiera (por su id de NoteX) se puede abrir por el enlace de compartir. */
    public static boolean notaCompartida(String nota) {
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(BASE + "/v1/note/share/" + nota).openConnection();
            h.setConnectTimeout(10_000);
            h.setReadTimeout(10_000);
            int codigo = h.getResponseCode();
            h.disconnect();
            return codigo == 200;
        } catch (Exception ex) {
            return false;
        }
    }

    /** El enlace para abrir la nota en NoteX. */
    public static String enlace(Context c, String id) {
        JSONObject e = estado(c, id);
        if (e == null || e.optString("nota").isEmpty()) return null;
        String l = e.optString("enlace", "");
        return l.isEmpty() ? "https://notexapp.com/share/" + e.optString("nota") : l;
    }

    /** Olvidar el vínculo con NoteX (para volver a subirla). La nota en NoteX no se toca. */
    public static void olvidar(Context c, String id) {
        archivoEstado(c, id).delete();
    }

    /* ---------- HTTP ---------- */

    private static JSONObject pedir(String metodo, String ruta, String key, JSONObject cuerpo) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(BASE + ruta).openConnection();
        h.setRequestMethod(metodo);
        h.setConnectTimeout(20_000);
        h.setReadTimeout(60_000);
        h.setRequestProperty("Accept", "application/json");
        h.setRequestProperty("X-API-Key", key);
        if (cuerpo != null) {
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = h.getOutputStream()) {
                out.write(cuerpo.toString().getBytes(StandardCharsets.UTF_8));
            }
        }
        int codigo = h.getResponseCode();
        InputStream in = codigo >= 400 ? h.getErrorStream() : h.getInputStream();
        String texto = "";
        if (in != null) {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            in.close();
            texto = b.toString("UTF-8");
        }
        h.disconnect();
        JSONObject r;
        try {
            r = new JSONObject(texto);
        } catch (Exception e) {
            r = new JSONObject();
        }
        if (codigo >= 400) {
            if (codigo == 401 || codigo == 403) throw new IllegalStateException("NoteX rechazó la key (" + codigo + ")");
            Object d = r.opt("detail");
            String m = d instanceof JSONObject ? ((JSONObject) d).optString("message") : d != null ? String.valueOf(d) : r.optString("message");
            throw new IllegalStateException("NoteX: " + (m == null || m.isEmpty() ? "error " + codigo : m));
        }
        return r;
    }

    private static String mensaje(Exception e) {
        if (e instanceof java.net.UnknownHostException) return "Sin conexión a internet";
        if (e instanceof java.net.SocketTimeoutException) return "NoteX tardó demasiado en responder";
        String m = e.getMessage();
        return m == null || m.isEmpty() ? e.getClass().getSimpleName() : m;
    }
}
