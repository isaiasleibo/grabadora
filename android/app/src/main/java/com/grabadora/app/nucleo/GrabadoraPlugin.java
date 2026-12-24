package com.grabadora.app.nucleo;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;

import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * El puente con la app (src/lib/grabadora.js). Corre en el proceso de la
 * interfaz; lo que toca la grabación va por Canal al proceso del grabador.
 *
 * Grabar: iniciar, pausar, reanudar, detener, estado.
 * Blindaje: protecciones (qué está prendido) y abrir (la pantalla de ajustes de cada una).
 * Archivos: lista, borrar, compartir, guardarEnMusica.
 */
@CapacitorPlugin(
    name = "Grabadora",
    permissions = {
        @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microfono"),
        @Permission(strings = { "android.permission.POST_NOTIFICATIONS" }, alias = "avisos")
    }
)
public class GrabadoraPlugin extends Plugin {

    /*
     * Capacitor atiende todos los métodos del plugin en un solo hilo, de a uno.
     * Lo que tarda (internet, leer o copiar audios) va acá aparte: si no, un
     * botón cualquiera esperaba a que terminara, y la app parecía tildada.
     */
    private static final Object sincronizando = new Object();
    private final ExecutorService fondo = Executors.newCachedThreadPool();

    private void aparte(PluginCall call, Runnable r) {
        fondo.execute(() -> {
            try {
                r.run();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Algo falló" : e.getMessage());
            }
        });
    }

    /* ---------- permisos ---------- */

    @Override
    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissionForAliases(new String[] { "microfono", "avisos" }, call, "permisosListos");
        } else {
            requestPermissionForAlias("microfono", call, "permisosListos");
        }
    }

    @PermissionCallback
    private void permisosListos(PluginCall call) {
        JSObject r = new JSObject();
        r.put("microfono", getPermissionState("microfono") == PermissionState.GRANTED);
        call.resolve(r);
    }

    /* ---------- grabar ---------- */

    @PluginMethod
    public void iniciar(PluginCall call) {
        if (getPermissionState("microfono") != PermissionState.GRANTED) {
            call.reject("Falta el permiso del micrófono");
            return;
        }
        call.resolve(aJS(Canal.llamar(getContext(), "iniciar")));
    }

    @PluginMethod
    public void detener(PluginCall call) {
        call.resolve(aJS(Canal.llamar(getContext(), "detener")));
    }

    @PluginMethod
    public void pausar(PluginCall call) {
        call.resolve(aJS(Canal.llamar(getContext(), "pausar")));
    }

    @PluginMethod
    public void reanudar(PluginCall call) {
        call.resolve(aJS(Canal.llamar(getContext(), "reanudar")));
    }

    /** Prender o apagar uno de los avisos de la app: "entrada" o "alerta". */
    @PluginMethod
    public void ponerAviso(PluginCall call) {
        String cual = call.getString("cual", "");
        if (!Estado.AVISO_ENTRADA.equals(cual) && !Estado.AVISO_ALERTA.equals(cual)) {
            call.reject("aviso desconocido");
            return;
        }
        call.resolve(aJS(Canal.llamar(getContext(), "aviso", cual + (call.getBoolean("si", true) ? ":si" : ":no"))));
    }

    @PluginMethod
    public void estado(PluginCall call) {
        // Con `desde`, trae también las muestras de volumen nuevas (para la onda).
        Object desde = call.getData().opt("desde");
        Bundle b = Canal.llamar(getContext(), "estado", desde == null ? null : String.valueOf(call.getData().optLong("desde", -1)));
        JSObject r = aJS(b);
        float[] niveles = b.getFloatArray("niveles");
        if (niveles != null) {
            JSArray a = new JSArray();
            for (float f : niveles) a.put((Object) (Math.round(f * 10000) / 10000.0));
            r.put("niveles", a);
            r.put("nivelSeq", b.getLong("nivelSeq"));
        }
        call.resolve(r);
    }

    /** El id de la grabación en curso, o null. Se pregunta al proceso del grabador. */
    private String enCurso() {
        Bundle b = Canal.llamar(getContext(), "estado");
        return b.getBoolean("activa") ? b.getString("id") : null;
    }

    private static JSObject aJS(Bundle b) {
        JSObject r = new JSObject();
        r.put("activa", b.getBoolean("activa"));
        r.put("grabando", b.getBoolean("grabando"));
        r.put("id", b.getString("id"));
        r.put("inicio", b.getLong("inicio"));
        r.put("pausada", b.getBoolean("pausada"));
        r.put("pausaDesde", b.getLong("pausaDesde"));
        r.put("pausadoMs", b.getLong("pausadoMs"));
        r.put("nivel", b.getFloat("nivel"));
        r.put("avisoEntrada", b.getBoolean("avisoEntrada", true));
        r.put("avisoAlerta", b.getBoolean("avisoAlerta", true));
        r.put("mudoMs", b.getLong("mudoMs"));
        r.put("problema", b.getString("problema"));
        r.put("elegida", b.getString("elegida"));
        r.put("elegidaDisponible", b.getBoolean("elegidaDisponible", true));
        r.put("entradaClave", b.getString("entradaClave"));
        r.put("entradaNombre", b.getString("entradaNombre"));
        return r;
    }

    /* ---------- entradas de audio ---------- */

    /** Las entradas conectadas ahora, y cuál usaría Android por su cuenta. */
    @PluginMethod
    public void entradas(PluginCall call) {
        java.util.List<android.media.AudioDeviceInfo> todas = Entradas.listar(getContext());
        android.media.AudioDeviceInfo pre = Entradas.predeterminada(todas);
        JSArray lista = new JSArray();
        for (android.media.AudioDeviceInfo d : todas) {
            JSObject o = new JSObject();
            o.put("clave", Entradas.clave(d));
            o.put("nombre", Entradas.nombre(d));
            o.put("tipo", d.getType());
            o.put("bluetooth", d.getType() == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO || d.getType() == 26);
            lista.put(o);
        }
        JSObject r = new JSObject();
        r.put("entradas", lista);
        r.put("predeterminada", pre != null ? Entradas.clave(pre) : null);
        call.resolve(r);
    }

    @PluginMethod
    public void elegirEntrada(PluginCall call) {
        call.resolve(aJS(Canal.llamar(getContext(), "elegirEntrada", call.getString("clave", Entradas.AUTO))));
    }

    /* ---------- blindaje ---------- */

    private static String fabricante() {
        return Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase(Locale.US);
    }

    private static boolean esXiaomi() {
        String f = fabricante();
        return f.contains("xiaomi") || f.contains("redmi") || f.contains("poco");
    }

    @PluginMethod
    public void protecciones(PluginCall call) {
        Context c = getContext();
        JSObject r = new JSObject();
        r.put("microfono", ContextCompat.checkSelfPermission(c, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED);
        // El permiso, y que las notificaciones de la app no estén apagadas. La fija
        // de "grabando" va aparte: ocultarla es una elección, no una falta.
        r.put("avisos", (Build.VERSION.SDK_INT < 33
            || ContextCompat.checkSelfPermission(c, "android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED)
            && c.getSystemService(NotificationManager.class).areNotificationsEnabled());
        r.put("avisoGrabando", Avisos.visibles(c));
        r.put("bateria", c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName()));
        r.put("superponer", Settings.canDrawOverlays(c));
        r.put("alarmas", Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager.class).canScheduleExactAlarms());
        r.put("pantallaCompleta", Build.VERSION.SDK_INT < 34 || c.getSystemService(NotificationManager.class).canUseFullScreenIntent());
        // Con el guardián (un servicio de accesibilidad) prendido, Android ya la
        // excluye de la pausa por falta de uso y muestra ese ajuste en gris.
        r.put("inactividad", Build.VERSION.SDK_INT < 30 || c.getPackageManager().isAutoRevokeWhitelisted() || Guardian.prendido(c));
        r.put("guardian", Guardian.prendido(c));
        r.put("fabricante", Build.MANUFACTURER);
        r.put("xiaomi", esXiaomi());
        r.put("android", Build.VERSION.SDK_INT);
        call.resolve(r);
    }

    /** Abre la pantalla de ajustes de una protección. Si la específica no existe, la ficha de la app. */
    @PluginMethod
    public void abrir(PluginCall call) {
        Context c = getContext();
        String cual = call.getString("cual", "");
        Uri pkg = Uri.parse("package:" + c.getPackageName());
        Intent[] intentos;
        switch (cual) {
            case "bateria":
                intentos = new Intent[] {
                    new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg),
                    new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
                };
                break;
            case "superponer":
                intentos = new Intent[] { new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg) };
                break;
            case "alarmas":
                intentos = new Intent[] { new Intent("android.settings.REQUEST_SCHEDULE_EXACT_ALARM", pkg) };
                break;
            case "pantallaCompleta":
                intentos = new Intent[] { new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", pkg) };
                break;
            case "inactividad":
                intentos = new Intent[] { new Intent("android.intent.action.AUTO_REVOKE_PERMISSIONS", pkg) };
                break;
            case "avisos":
                intentos = new Intent[] {
                    new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName()),
                };
                break;
            case "avisoGrabando":
                Avisos.canales(c); // si nunca se grabó, el canal todavía no existe
                intentos = new Intent[] {
                    new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName())
                        .putExtra(Settings.EXTRA_CHANNEL_ID, Avisos.CANAL_GRABANDO),
                    new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName()),
                };
                break;
            case "guardian": {
                Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
                i.putExtra(":settings:fragment_args_key", new ComponentName(c, Guardian.class).flattenToString());
                intentos = new Intent[] { i };
                break;
            }
            case "xiaomiInicio":
                intentos = new Intent[] {
                    new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")),
                    new Intent("miui.intent.action.OP_AUTO_START").addCategory(Intent.CATEGORY_DEFAULT),
                };
                break;
            case "xiaomiPermisos":
                // "Mostrar ventanas emergentes en segundo plano" y "Abrir nuevas ventanas en segundo plano".
                intentos = new Intent[] {
                    new Intent("miui.intent.action.APP_PERM_EDITOR")
                        .setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity")
                        .putExtra("extra_pkgname", c.getPackageName()),
                    new Intent("miui.intent.action.APP_PERM_EDITOR")
                        .setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.AppPermissionsEditorActivity")
                        .putExtra("extra_pkgname", c.getPackageName()),
                };
                break;
            case "xiaomiBateria":
                intentos = new Intent[] {
                    new Intent().setComponent(new ComponentName("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"))
                        .putExtra("package_name", c.getPackageName())
                        .putExtra("package_label", "Grabadora"),
                };
                break;
            default:
                intentos = new Intent[0];
        }
        intentos = Arrays.copyOf(intentos, intentos.length + 1);
        intentos[intentos.length - 1] = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
        for (Intent i : intentos) {
            try {
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);
                call.resolve();
                return;
            } catch (Exception siguiente) {
                // esa pantalla no existe en este teléfono: la que sigue
            }
        }
        call.reject("No se pudo abrir");
    }

    /* ---------- NoteX ---------- */

    @Override
    public void load() {
        super.load();
        Notex.retomar(getContext());
    }

    @PluginMethod
    public void notexCuenta(PluginCall call) {
        JSObject r = new JSObject();
        r.put("conectada", Notex.cuenta(getContext()) != null);
        r.put("cuenta", Notex.cuenta(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void notexConectar(PluginCall call) {
        aparte(call, () -> {
            try {
                String nombre = Notex.conectar(getContext(), call.getString("key"));
                JSObject r = new JSObject();
                r.put("conectada", true);
                r.put("cuenta", nombre);
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "No se pudo conectar" : e.getMessage());
            }
        });
    }

    @PluginMethod
    public void notexDesconectar(PluginCall call) {
        Notex.desconectar(getContext());
        call.resolve();
    }

    @PluginMethod
    public void notexSubir(PluginCall call) {
        aparte(call, () -> {
            try {
                Notex.subir(getContext(), call.getString("id", ""));
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    @PluginMethod
    public void notexSincronizar(PluginCall call) {
        aparte(call, () -> {
            // Una a la vez: si ya hay una andando, esta espera y trae lo fresco.
            try {
                synchronized (sincronizando) {
                    Notex.sincronizar(getContext());
                }
                call.resolve();
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    /**
     * Abrir la nota: si está compartida, por su enlace (abre esa nota). Si no,
     * la app de NoteX (no tiene enlace para una nota propia; las recién subidas
     * quedan primeras en su lista), o la web si la app no está instalada.
     */
    @PluginMethod
    public void notexAbrir(PluginCall call) {
        aparte(call, () -> {
            Context c = getContext();
            String id = call.getString("id", "");
            String l = Notex.enlace(c, id);
            if (l == null) {
                call.reject("Esa grabación no está en NoteX");
                return;
            }
            boolean directo = Notex.compartida(c, id);
            Intent i = directo ? null : c.getPackageManager().getLaunchIntentForPackage("com.sota.ainotex");
            if (i == null) i = new Intent(Intent.ACTION_VIEW, Uri.parse(directo ? l : "https://notexapp.com/app"));
            try {
                c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                JSObject r = new JSObject();
                r.put("directo", directo);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("No se pudo abrir NoteX");
            }
        });
    }

    /** Las notas de NoteX que no salieron de este teléfono (sin repetir las propias). */
    @PluginMethod
    public void notexNotas(PluginCall call) {
        aparte(call, () -> {
            try {
                JSObject r = new JSObject();
                r.put("notas", new JSArray(Notex.notasAjenas(getContext()).toString()));
                call.resolve(r);
            } catch (Exception e) {
                call.reject(e.getMessage());
            }
        });
    }

    /** Abrir una nota de NoteX por su id: directo si está compartida, si no la app de NoteX. */
    @PluginMethod
    public void notexAbrirNota(PluginCall call) {
        aparte(call, () -> {
            Context c = getContext();
            String nota = call.getString("nota", "");
            boolean directo = !nota.isEmpty() && Notex.notaCompartida(nota);
            Intent i = directo ? null : c.getPackageManager().getLaunchIntentForPackage("com.sota.ainotex");
            if (i == null) i = new Intent(Intent.ACTION_VIEW, Uri.parse(directo ? "https://notexapp.com/share/" + nota : "https://notexapp.com/app"));
            try {
                c.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                JSObject r = new JSObject();
                r.put("directo", directo);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("No se pudo abrir NoteX");
            }
        });
    }

    @PluginMethod
    public void notexOlvidar(PluginCall call) {
        Notex.olvidar(getContext(), call.getString("id", ""));
        call.resolve();
    }

    /* ---------- reproducir ---------- */

    @PluginMethod
    public void reproducir(PluginCall call) {
        String id = call.getString("id", "");
        if (id.equals(enCurso())) {
            call.reject("Se puede escuchar cuando la detengas");
            return;
        }
        try {
            // getLong de Capacitor devuelve el valor por defecto si el número llega como
            // Integer (cualquier cosa menor a ~24 días en ms): se lee directo del JSON.
            Reproductor.ir(getContext(), id, call.getData().optLong("desdeMs", 0L), call.getBoolean("sonar", true));
            estadoReproduccion(call);
        } catch (Exception e) {
            call.reject("No se pudo reproducir: " + e.getMessage());
        }
    }

    @PluginMethod
    public void pausarReproduccion(PluginCall call) {
        Reproductor.pausar();
        estadoReproduccion(call);
    }

    @PluginMethod
    public void seguirReproduccion(PluginCall call) {
        try {
            Reproductor.seguir(getContext());
        } catch (Exception e) {
            call.reject("No se pudo reproducir: " + e.getMessage());
            return;
        }
        estadoReproduccion(call);
    }

    @PluginMethod
    public void cerrarReproduccion(PluginCall call) {
        Reproductor.cerrar();
        estadoReproduccion(call);
    }

    @PluginMethod
    public void estadoReproduccion(PluginCall call) {
        JSObject r = new JSObject();
        for (java.util.Map.Entry<String, Object> e : Reproductor.estado().entrySet()) r.put(e.getKey(), e.getValue());
        call.resolve(r);
    }

    /* ---------- archivos ---------- */

    private static File[] partes(File carpeta) {
        File[] fs = carpeta.listFiles((d, n) -> n.startsWith("parte-") && n.endsWith(".aac"));
        if (fs == null) return new File[0];
        Arrays.sort(fs, (a, b) -> a.getName().compareTo(b.getName()));
        return fs;
    }

    @PluginMethod
    public void lista(PluginCall call) {
        aparte(call, () -> {
            Context c = getContext();
            String enCurso = enCurso();
            JSArray out = new JSArray();
            File[] carpetas = Estado.raiz(c).listFiles(File::isDirectory);
            if (carpetas != null) {
                Arrays.sort(carpetas, (a, b) -> b.getName().compareTo(a.getName()));
                for (File carpeta : carpetas) {
                    try {
                        JSObject r = new JSObject();
                        File metaF = new File(carpeta, "meta.json");
                        JSONObject meta = metaF.exists() ? new JSONObject(Estado.leer(metaF)) : new JSONObject();
                        r.put("id", carpeta.getName());
                        r.put("inicio", meta.optLong("inicio", carpeta.lastModified()));
                        r.put("fin", meta.has("fin") ? meta.optLong("fin") : null);
                        r.put("enCurso", carpeta.getName().equals(enCurso));
                        JSArray ps = new JSArray();
                        long bytes = 0;
                        long duracion = 0;
                        for (File f : partes(carpeta)) {
                            if (f.length() == 0) continue;
                            JSObject p = new JSObject();
                            p.put("nombre", f.getName());
                            p.put("ruta", f.getAbsolutePath());
                            p.put("bytes", f.length());
                            long ms = Reproductor.duracionMs(f);
                            p.put("duracionMs", ms);
                            p.put("desdeMs", duracion);
                            duracion += ms;
                            bytes += f.length();
                            ps.put(p);
                        }
                        r.put("partes", ps);
                        r.put("bytes", bytes);
                        r.put("duracionMs", duracion);
                        JSArray evs = new JSArray();
                        File evF = new File(carpeta, "eventos.jsonl");
                        if (evF.exists()) {
                            try (BufferedReader br = new BufferedReader(new FileReader(evF))) {
                                String linea;
                                while ((linea = br.readLine()) != null) {
                                    try {
                                        evs.put(new JSONObject(linea));
                                    } catch (Exception rota) {
                                        // una línea cortada por un apagón
                                    }
                                }
                            }
                        }
                        r.put("eventos", evs);
                        JSONObject nx = Notex.estado(c, carpeta.getName());
                        if (nx != null) r.put("notex", new JSObject(nx.toString()));
                        out.put(r);
                    } catch (Exception e) {
                        // una carpeta rota no frena a las demás
                    }
                }
            }
            JSObject res = new JSObject();
            res.put("grabaciones", out);
            res.put("libreBytes", Estado.raiz(c).getParentFile().getUsableSpace());
            call.resolve(res);
        });
    }

    @PluginMethod
    public void borrar(PluginCall call) {
        aparte(call, () -> {
            Context c = getContext();
            String id = call.getString("id", "");
            if (id.isEmpty() || id.contains("/") || id.contains("..")) {
                call.reject("id inválido");
                return;
            }
            if (id.equals(enCurso())) {
                call.reject("No se puede borrar la grabación en curso");
                return;
            }
            Reproductor.olvidar(id);
            File carpeta = Estado.carpeta(c, id);
            File[] hijos = carpeta.listFiles();
            if (hijos != null) for (File f : hijos) f.delete();
            carpeta.delete();
            call.resolve();
        });
    }

    /** Une las partes en un solo .aac (con ADTS alcanza con pegarlas). */
    private File unir(String id, File destino) throws Exception {
        File carpeta = Estado.carpeta(getContext(), id);
        destino.getParentFile().mkdirs();
        try (OutputStream out = new FileOutputStream(destino)) {
            copiarPartes(carpeta, out);
        }
        return destino;
    }

    private static void copiarPartes(File carpeta, OutputStream out) throws Exception {
        byte[] buf = new byte[256 * 1024];
        for (File f : partes(carpeta)) {
            try (InputStream in = new FileInputStream(f)) {
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            }
        }
    }

    @PluginMethod
    public void compartir(PluginCall call) {
        aparte(call, () -> {
            Context c = getContext();
            String id = call.getString("id", "");
            try {
                File dir = new File(c.getCacheDir(), "compartir");
                File[] viejos = dir.listFiles();
                if (viejos != null) for (File f : viejos) f.delete();
                File f = unir(id, new File(dir, "grabacion-" + id + ".aac"));
                Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", f);
                Intent send = new Intent(Intent.ACTION_SEND)
                    .setType("audio/aac")
                    .putExtra(Intent.EXTRA_STREAM, uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent chooser = Intent.createChooser(send, "Compartir grabación").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(chooser);
                call.resolve();
            } catch (Exception e) {
                call.reject("No se pudo compartir: " + e.getMessage());
            }
        });
    }

    /** Una copia en Música/Grabadora, donde la ven las demás apps y no se borra con la app. */
    @PluginMethod
    public void guardarEnMusica(PluginCall call) {
        aparte(call, () -> {
            if (Build.VERSION.SDK_INT < 29) {
                call.reject("Hace falta Android 10 o más nuevo");
                return;
            }
            Context c = getContext();
            String id = call.getString("id", "");
            ContentResolver cr = c.getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.Audio.Media.DISPLAY_NAME, "grabacion-" + id + ".aac");
            v.put(MediaStore.Audio.Media.MIME_TYPE, "audio/aac");
            v.put(MediaStore.Audio.Media.RELATIVE_PATH, "Music/Grabadora");
            v.put(MediaStore.Audio.Media.IS_PENDING, 1);
            Uri uri = cr.insert(MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
            if (uri == null) {
                call.reject("No se pudo crear el archivo");
                return;
            }
            try (OutputStream out = cr.openOutputStream(uri)) {
                copiarPartes(Estado.carpeta(c, id), out);
            } catch (Exception e) {
                cr.delete(uri, null, null);
                call.reject("No se pudo guardar: " + e.getMessage());
                return;
            }
            v.clear();
            v.put(MediaStore.Audio.Media.IS_PENDING, 0);
            cr.update(uri, v, null, null);
            JSObject r = new JSObject();
            r.put("ruta", "Música/Grabadora/grabacion-" + id + ".aac");
            call.resolve(r);
        });
    }
}
