package com.grabadora.app.nucleo;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import androidx.core.content.ContextCompat;

import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;

/**
 * La grabación, en un servicio en primer plano que no se detiene hasta que
 * `Estado.activa` pasa a falso (el botón de detener).
 *
 * Las capas, de adentro hacia afuera:
 *
 *  1. El motor (`tramo`) lee el micrófono, codifica a AAC y escribe ADTS: cada
 *     cuadro de audio es independiente, así que un archivo cortado de golpe
 *     (batería, cuelgue) se escucha entero hasta el último segundo escrito. Se
 *     sincroniza al disco cada 5 segundos.
 *  2. Si el motor falla (micrófono ocupado, códec que se cae, disco lleno), el
 *     bucle lo vuelve a armar con espera creciente, sin rendirse nunca.
 *  3. Si el micrófono entrega silencio absoluto (otra app lo tomó, una
 *     llamada), prueba la otra fuente de audio.
 *  4. Si matan el servicio: START_STICKY (Android lo relanza), onDestroy y
 *     onTaskRemoved programan una alarma para relanzarlo, y el vigía revisa
 *     cada pocos minutos de todos modos.
 *  5. Si Android no deja abrir el micrófono desde atrás (Android 14+ después
 *     de reiniciar), el servicio se queda vivo como "uso especial", abre el
 *     Lanzador para pasar al frente un instante, y si eso tampoco puede, deja
 *     una notificación que suena para que la toques.
 */
public class GrabadoraService extends Service {

    private static final String TAG = "Grabadora";

    public static final String ACCION_DETENER = "detener";
    public static final String EXTRA_MOTIVO = "motivo";
    /** Lo arrancó algo que estaba a la vista (la app, el Lanzador): puede abrir el micrófono. */
    public static final String EXTRA_FRENTE = "frente";

    static final int FRECUENCIA = 32000;
    private static final int IDX_FRECUENCIA = 5; // 32000 Hz en la tabla de ADTS
    public static final int BITRATE = 32000; // voz clara; ~16 MB por hora con las cabeceras
    private static final long PARTE_MS = 30 * 60_000L;
    private static final long SYNC_MS = 5_000L;

    // El estado, visible para el plugin y los vigías (mismo proceso).
    public static volatile boolean corriendo = false;
    public static volatile boolean conMicrofono = false;
    public static volatile long latido = 0;
    public static volatile float nivel = 0f;
    public static volatile String problema = null;
    /** En pausa: el motor sigue leyendo el micrófono pero no escribe. La lleva Estado; esto es la copia rápida. */
    public static volatile boolean pausada = false;

    // La entrada de audio por la que está grabando de verdad (lo que dice Android).
    public static volatile String entradaClave = null;
    public static volatile String entradaNombre = null;
    public static volatile boolean elegidaDisponible = true;
    private static volatile AudioRecord recActual = null;

    /** Aplicar la entrada elegida a la grabación en curso, sin cortarla. */
    static void cambiarEntrada(Context c) {
        AudioRecord r = recActual;
        elegidaDisponible = Entradas.aplicar(c, r);
    }
    private static volatile long ultimoSonido = 0;

    /** Grabando de verdad: el hilo está vivo y dio señales hace poco. */
    public static boolean vivo() {
        return corriendo && conMicrofono && SystemClock.elapsedRealtime() - latido < 60_000;
    }

    /** Pausar o reanudar (solo desde la app, vía Canal). Cambia la notificación en el acto. */
    static void pausar(Context c, boolean enPausa) {
        if (enPausa) Estado.pausar(c);
        else Estado.reanudar(c);
        pausada = Estado.pausada(c);
        if (corriendo) renotificar(c);
    }

    /** Vuelve a publicar la notificación de "grabando" (por ejemplo, si la deslizaron). */
    static void renotificar(Context c) {
        try {
            c.getSystemService(NotificationManager.class)
                .notify(Avisos.ID_GRABANDO, conMicrofono ? Avisos.grabando(c, problema) : Avisos.esperando(c));
            if (corriendo) Avisos.mostrarEntrada(c, entradaNombre);
        } catch (Exception ignorada) {
            // sin permiso de notificaciones: no hay nada que mostrar
        }
    }

    /**
     * Los auriculares Bluetooth cortan a cero cuando nadie habla (su filtro de
     * ruido). Ahí el silencio absoluto es normal y no quiere decir que otra app
     * tenga el micrófono: no se cuenta.
     */
    private static boolean rutaBluetooth() {
        String k = entradaClave;
        return k != null && (k.startsWith("7:") || k.startsWith("26:"));
    }

    public static long mudoMs() {
        if (!corriendo || rutaBluetooth()) return 0;
        return SystemClock.elapsedRealtime() - ultimoSonido;
    }

    private Thread hilo;
    private volatile boolean detener = false;
    private volatile boolean reiniciarTramo = false;
    private volatile boolean fuenteAlternativa = false;
    private boolean micDesdeFrente = false;
    private long ultimoCambioFuente = 0;
    private String id;
    private PowerManager.WakeLock wakeLock;
    private Handler h;
    private BroadcastReceiver apagado;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        h = new Handler(Looper.getMainLooper());
        Avisos.canales(this);
        // Al apagar el teléfono: cerrar el archivo prolijo. `activa` queda en
        // verdadero, así que al encender retoma.
        apagado = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                Estado.evento(c, id, "apagado", "el teléfono se está apagando", 0);
                detener = true;
            }
        };
        IntentFilter f = new IntentFilter(Intent.ACTION_SHUTDOWN);
        f.addAction("android.intent.action.QUICKBOOT_POWEROFF");
        ContextCompat.registerReceiver(this, apagado, f, ContextCompat.RECEIVER_EXPORTED);
        getSystemService(android.media.AudioManager.class).registerAudioDeviceCallback(alCambiarDispositivos, h);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACCION_DETENER.equals(intent.getAction())) {
            detener = true;
            if (!corriendo) cerrarServicio();
            return START_NOT_STICKY;
        }
        if (!Estado.activa(this)) {
            // Nada que grabar: puede ser un relanzamiento viejo después de detener.
            if (!corriendo) cerrarServicio();
            return START_NOT_STICKY;
        }

        boolean frente = intent != null && intent.getBooleanExtra(EXTRA_FRENTE, false);
        String motivo = intent == null ? "Android relanzó el servicio" : intent.getStringExtra(EXTRA_MOTIVO);

        if (!primerPlano()) {
            // Android no dejó abrir el micrófono desde atrás. Se queda vivo y pide ayuda.
            Reanimar.abrirLanzador(this, motivo);
            Avisos.alertaRetomar(this);
            h.removeCallbacks(reintentar);
            h.postDelayed(reintentar, 30_000);
            return START_STICKY;
        }
        h.removeCallbacks(reintentar);
        Avisos.quitarAlerta(this);

        if (frente && !micDesdeFrente) {
            micDesdeFrente = true;
            // Si el motor arrancó desde atrás, en Android 11-13 puede estar oyendo
            // ceros: ahora que hay permiso pleno, se rearma.
            if (corriendo) reiniciarTramo = true;
        } else if (!frente && !micDesdeFrente) {
            Reanimar.abrirLanzador(this, motivo);
        }

        if (!corriendo) arrancar(motivo == null ? "" : motivo);
        Vigia.programar(this);
        return START_STICKY;
    }

    private final Runnable reintentar = () -> {
        if (!Estado.activa(this) || conMicrofono) return;
        onStartCommand(new Intent().putExtra(EXTRA_MOTIVO, "reintento"), 0, 0);
    };

    /** Pasa a primer plano con el micrófono. Si no se puede, queda como "uso especial" y devuelve false. */
    private boolean primerPlano() {
        Notification n = Avisos.grabando(this, problema);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                startForeground(Avisos.ID_GRABANDO, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            } else {
                startForeground(Avisos.ID_GRABANDO, n);
            }
            conMicrofono = true;
            return true;
        } catch (Exception e) {
            Log.w(TAG, "sin micrófono desde atrás", e);
            conMicrofono = false;
            try {
                if (Build.VERSION.SDK_INT >= 34) {
                    startForeground(Avisos.ID_GRABANDO, Avisos.esperando(this), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
                }
            } catch (Exception e2) {
                Log.e(TAG, "tampoco como uso especial", e2);
            }
            return false;
        }
    }

    private void arrancar(String motivo) {
        id = Estado.id(this);
        detener = false;
        reiniciarTramo = false;
        corriendo = true;
        pausada = Estado.pausada(this);
        latido = SystemClock.elapsedRealtime();
        ultimoSonido = latido;

        if (Estado.primeraVez(this)) {
            Estado.evento(this, id, "inicio", null, 0);
            ondaDesdeCero();
        } else {
            leerOnda();
            long hueco = System.currentTimeMillis() - Estado.ultimoLatido(this);
            Estado.evento(this, id, "retomada", motivo, Math.max(0, hueco));
        }

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (wakeLock == null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "grabadora:grabando");
            wakeLock.setReferenceCounted(false);
        }
        wakeLock.acquire(); // sin tiempo límite: se suelta solo al detener

        hilo = new Thread(this::bucle, "grabadora");
        hilo.setPriority(Thread.MAX_PRIORITY);
        hilo.start();
        h.removeCallbacks(pulso);
        h.post(pulso);
    }

    /** Cada 10 segundos: anota que sigue vivo, revisa al motor y refresca la notificación. */
    private final Runnable pulso = new Runnable() {
        private int vueltas = 0;

        @Override
        public void run() {
            if (!corriendo) return;
            Estado.latido(GrabadoraService.this);
            long ahora = SystemClock.elapsedRealtime();

            String p = null;
            File raiz = Estado.raiz(GrabadoraService.this);
            if (raiz.getUsableSpace() < 300L * 1024 * 1024) p = "Queda poco espacio en el teléfono. Liberá lugar para no perder audio.";
            if (ahora - latido > 90_000) {
                // El hilo quedó trabado dentro del sistema y no vuelve: se reinicia el
                // proceso entero, que es lo único que lo destraba. La alarma lo relanza.
                Estado.evento(GrabadoraService.this, id, "error", "motor colgado; se reinicia la app", 0);
                Vigia.pronto(GrabadoraService.this, 2_000);
                android.os.Process.killProcess(android.os.Process.myPid());
                return;
            } else if (ahora - latido > 30_000) {
                // El hilo se colgó en algo: se rearma.
                p = "El micrófono no responde; reintentando.";
                reiniciarTramo = true;
                if (hilo != null) hilo.interrupt();
            } else if (mudoMs() > 15_000 && !pausada) {
                p = "El micrófono entrega silencio total (¿llamada, otra app o el bloqueo de micrófono?). Sigue intentando.";
                if (!micDesdeFrente) Avisos.alertaRetomar(GrabadoraService.this);
            }
            if (p == null) p = problema;

            // Cada minuto, la notificación de nuevo: desde Android 14 se puede
            // descartar con un deslizamiento, y es mejor que esté a la vista.
            if (vueltas++ % 6 == 0 || p != null) {
                try {
                    getSystemService(NotificationManager.class).notify(Avisos.ID_GRABANDO, Avisos.grabando(GrabadoraService.this, p));
                    Avisos.mostrarEntrada(GrabadoraService.this, entradaNombre);
                } catch (Exception ignorada) {
                    // sin permiso de notificaciones: el servicio sigue igual
                }
            }
            h.postDelayed(this, 10_000);
        }
    };

    /** El bucle que nunca se rinde: si el motor se cae, lo vuelve a armar. */
    private void bucle() {
        int fallos = 0;
        while (!detener) {
            boolean bien = false;
            try {
                tramo();
                bien = true;
            } catch (Throwable e) {
                Log.e(TAG, "el motor se cayó", e);
                problema = "Reintentando: " + e.getMessage();
                Estado.evento(this, id, "error", String.valueOf(e), 0);
            }
            if (detener) break;
            latido = SystemClock.elapsedRealtime(); // falla, pero el bucle está vivo
            if (reiniciarTramo || bien) {
                reiniciarTramo = false;
                fallos = 0;
                continue;
            }
            fallos++;
            try {
                Thread.sleep(Math.min(15_000L, 500L * fallos * fallos));
            } catch (InterruptedException ignorada) {
                // a reintentar ya
            }
        }
        corriendo = false;
        nivel = 0f;
        h.post(this::alTerminar);
    }

    /**
     * Un tramo continuo de grabación: abre micrófono y códec, y escribe hasta que
     * toque detener o rearmar. Cualquier problema sale como excepción.
     */
    private void tramo() throws Exception {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            throw new IllegalStateException("falta el permiso del micrófono");
        }
        int fuente = fuenteAlternativa ? MediaRecorder.AudioSource.VOICE_RECOGNITION : MediaRecorder.AudioSource.MIC;
        int min = AudioRecord.getMinBufferSize(FRECUENCIA, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec = null;
        MediaCodec codec = null;
        FileOutputStream fos = null;
        BufferedOutputStream out = null;
        try {
            rec = new AudioRecord(fuente, FRECUENCIA, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min * 4, 16384));
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException("el micrófono no se pudo abrir");

            MediaFormat f = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, FRECUENCIA, 1);
            f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            f.setInteger(MediaFormat.KEY_BIT_RATE, BITRATE);
            f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
            codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
            codec.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            codec.start();

            elegidaDisponible = Entradas.aplicar(this, rec);
            rec.addOnRoutingChangedListener(alCambiarRuta, h);
            rec.startRecording();
            if (rec.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) throw new IllegalStateException("el micrófono está ocupado");
            recActual = rec;
            anotarRuta(rec.getRoutedDevice());

            File archivo = Estado.nuevaParte(this, id);
            fos = new FileOutputStream(archivo);
            out = new BufferedOutputStream(fos, 64 * 1024);
            problema = null;
            ultimoSonido = SystemClock.elapsedRealtime();
            boolean conGuardian = Guardian.prendido(this);

            long inicioParte = SystemClock.elapsedRealtime();
            long ultimoSync = inicioParte;
            long muestras = 0;
            byte[] pcm = new byte[2048];
            byte[] cuadro = new byte[4096];
            boolean enPausa = false;
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            boolean finEnviado = false;
            int esperasFin = 0;

            while (true) {
                // 1. Del micrófono al códec.
                if (!finEnviado) {
                    int n = rec.read(pcm, 0, pcm.length);
                    if (n < 0) throw new IllegalStateException("el micrófono dejó de responder (" + n + ")");
                    latido = SystemClock.elapsedRealtime();
                    if (pausada != enPausa) {
                        enPausa = pausada;
                        if (enPausa) {
                            // Lo grabado hasta acá, al disco ya.
                            out.flush();
                            fos.getFD().sync();
                            guardarOnda();
                            nivel = 0f;
                        }
                    }
                    if (enPausa) {
                        // En pausa el micrófono se lee (si no, se llena y se traba) pero
                        // se descarta. Tampoco cuenta como silencio sospechoso.
                        ultimoSonido = latido;
                    } else if (n > 0) {
                        medir(pcm, n);
                        int entrada = codec.dequeueInputBuffer(20_000);
                        if (entrada >= 0) {
                            ByteBuffer bb = codec.getInputBuffer(entrada);
                            bb.clear();
                            int cabe = Math.min(n, bb.remaining());
                            bb.put(pcm, 0, cabe);
                            codec.queueInputBuffer(entrada, 0, cabe, muestras * 1_000_000L / FRECUENCIA, 0);
                            muestras += cabe / 2;
                        }
                    }
                    if (detener || reiniciarTramo) {
                        int entrada = codec.dequeueInputBuffer(50_000);
                        if (entrada >= 0) {
                            codec.queueInputBuffer(entrada, 0, 0, muestras * 1_000_000L / FRECUENCIA, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            finEnviado = true;
                        }
                    }
                    // Silencio absoluto: Android le da ceros a quien no tiene el
                    // micrófono. Con el guardián prendido, la otra fuente sí oye.
                    long ahora = SystemClock.elapsedRealtime();
                    if (mudoMs() > 4_000 && conGuardian && ahora - ultimoCambioFuente > 20_000) {
                        ultimoCambioFuente = ahora;
                        fuenteAlternativa = !fuenteAlternativa;
                        Estado.evento(this, id, "fuente", fuenteAlternativa ? "reconocimiento de voz" : "micrófono", 0);
                        reiniciarTramo = true;
                    }
                }

                // 2. Del códec al archivo, cada cuadro con su cabecera ADTS.
                boolean terminado = false;
                while (true) {
                    int salida = codec.dequeueOutputBuffer(info, finEnviado ? 20_000 : 0);
                    if (salida == MediaCodec.INFO_TRY_AGAIN_LATER) {
                        if (finEnviado && ++esperasFin > 100) terminado = true; // el códec no cierra: basta
                        break;
                    }
                    if (salida < 0) continue; // cambio de formato: ADTS no lo necesita
                    ByteBuffer datos = codec.getOutputBuffer(salida);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && info.size > 0 && datos != null) {
                        int largo = info.size + 7;
                        if (cuadro.length < largo) cuadro = new byte[largo];
                        adts(cuadro, largo);
                        datos.position(info.offset);
                        datos.get(cuadro, 7, info.size);
                        out.write(cuadro, 0, largo);
                    }
                    codec.releaseOutputBuffer(salida, false);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                        terminado = true;
                        break;
                    }
                }
                if (terminado) break;

                // 3. Al disco de verdad cada 5 s, y un archivo nuevo cada media hora.
                long ahora = SystemClock.elapsedRealtime();
                if (ahora - ultimoSync > SYNC_MS) {
                    out.flush();
                    fos.getFD().sync();
                    if (!enPausa) guardarOnda();
                    ultimoSync = ahora;
                }
                if (ahora - inicioParte > PARTE_MS && !enPausa) {
                    out.flush();
                    fos.getFD().sync();
                    out.close();
                    archivo = Estado.nuevaParte(this, id);
                    fos = new FileOutputStream(archivo);
                    out = new BufferedOutputStream(fos, 64 * 1024);
                    inicioParte = ahora;
                }
            }
        } finally {
            nivel = 0f;
            if (out != null) {
                try {
                    out.flush();
                    fos.getFD().sync();
                    out.close();
                } catch (Exception ignorada) {
                }
            }
            if (rec != null) {
                recActual = null;
                rec.removeOnRoutingChangedListener(alCambiarRuta);
                try {
                    rec.stop();
                } catch (Exception ignorada) {
                }
                rec.release();
            }
            if (codec != null) {
                try {
                    codec.stop();
                } catch (Exception ignorada) {
                }
                codec.release();
            }
        }
    }

    /** Android movió la grabación a otra entrada (se conectó o desconectó algo, o se pidió otra). */
    private final AudioRecord.OnRoutingChangedListener alCambiarRuta = r -> anotarRuta(r.getRoutedDevice());

    private void anotarRuta(android.media.AudioDeviceInfo d) {
        if (d == null) return;
        String k = Entradas.clave(d);
        if (k.equals(entradaClave)) return;
        String antes = entradaNombre;
        entradaClave = k;
        entradaNombre = Entradas.nombre(d);
        Estado.evento(this, id, "entrada", antes == null ? entradaNombre : antes + " → " + entradaNombre, 0);
        Avisos.mostrarEntrada(this, entradaNombre);
    }

    /** Si se conecta o desconecta algo, se vuelve a pedir la elegida (por si es la que volvió). */
    private final android.media.AudioDeviceCallback alCambiarDispositivos = new android.media.AudioDeviceCallback() {
        @Override
        public void onAudioDevicesAdded(android.media.AudioDeviceInfo[] agregados) {
            if (corriendo) cambiarEntrada(GrabadoraService.this);
        }

        @Override
        public void onAudioDevicesRemoved(android.media.AudioDeviceInfo[] quitados) {
            if (corriendo) cambiarEntrada(GrabadoraService.this);
        }
    };

    /** Cabecera ADTS de 7 bytes: AAC-LC, mono, 32 kHz. */
    private static void adts(byte[] h, int largo) {
        h[0] = (byte) 0xFF;
        h[1] = (byte) 0xF1;
        h[2] = (byte) ((1 << 6) | (IDX_FRECUENCIA << 2));
        h[3] = (byte) ((1 << 6) | (largo >> 11));
        h[4] = (byte) ((largo & 0x7FF) >> 3);
        h[5] = (byte) (((largo & 7) << 5) | 0x1F);
        h[6] = (byte) 0xFC;
    }

    /** El volumen del pedazo recién leído, y si llegó algo que no sea silencio absoluto. */
    private static void medir(byte[] pcm, int leidos) {
        double suma = 0;
        boolean hayAlgo = false;
        for (int k = 0; k + 1 < leidos; k += 2) {
            int v = (short) ((pcm[k] & 0xff) | (pcm[k + 1] << 8));
            if (v != 0) hayAlgo = true;
            suma += (double) v * v;
        }
        nivel = (float) (Math.sqrt(suma / Math.max(1, leidos / 2)) / 32768.0);
        if (hayAlgo) ultimoSonido = SystemClock.elapsedRealtime();
        synchronized (historial) {
            historial[(int) (muestrasNivel % HISTORIAL)] = nivel;
            muestrasNivel++;
        }
    }

    // Un volumen por cada lectura del micrófono (cada 32 ms), numerados. La
    // interfaz pide "desde la última que vio" y las dibuja a ritmo parejo, sin
    // depender de cuándo llega cada consulta.
    private static final int HISTORIAL = 256;
    private static final float[] historial = new float[HISTORIAL];
    private static long muestrasNivel = 0;
    private static long primeraMuestra = 0; // donde empieza esta grabación: lo de antes era de otra

    private static void ondaDesdeCero() {
        synchronized (historial) {
            primeraMuestra = muestrasNivel;
        }
    }

    // La onda también va al disco (1 KB, junto con cada sync): si Android mata el
    // proceso o se actualiza la app, al retomar se sigue viendo llena. Es solo un
    // dibujo: si algo falla, no se toca la grabación.
    private File archivoOnda() {
        return new File(Estado.carpeta(this, id), "onda.bin");
    }

    private void guardarOnda() {
        float[] v = nivelesDesde(0, new long[1]);
        ByteBuffer b = ByteBuffer.allocate(v.length * 4);
        for (float f : v) b.putFloat(f);
        try (FileOutputStream o = new FileOutputStream(archivoOnda())) {
            o.write(b.array());
        } catch (Exception e) {
            Log.w(TAG, "guardar la onda", e);
        }
    }

    private void leerOnda() {
        synchronized (historial) {
            if (muestrasNivel > primeraMuestra) return; // el proceso siguió vivo: ya está
            File f = archivoOnda();
            if (!f.exists()) return;
            try (DataInputStream in = new DataInputStream(new FileInputStream(f))) {
                for (long n = Math.min(HISTORIAL, f.length() / 4); n > 0; n--) {
                    historial[(int) (muestrasNivel % HISTORIAL)] = in.readFloat();
                    muestrasNivel++;
                }
            } catch (Exception e) {
                Log.w(TAG, "leer la onda", e);
            }
        }
    }

    /**
     * Las muestras de volumen desde `desde` (como mucho las últimas 256), y el
     * número de la próxima. Con -1 (recién se abre la app), todas las que haya.
     */
    static float[] nivelesDesde(long desde, long[] proxima) {
        synchronized (historial) {
            long fin = muestrasNivel;
            // Un número que todavía no existe es de antes de que el proceso se
            // reiniciara (y volviera a contar de cero): también van todas.
            if (desde > fin) desde = 0;
            long ini = Math.max(Math.max(primeraMuestra, desde), fin - HISTORIAL);
            float[] r = new float[(int) (fin - ini)];
            for (long k = ini; k < fin; k++) r[(int) (k - ini)] = historial[(int) (k % HISTORIAL)];
            proxima[0] = fin;
            return r;
        }
    }

    private void alTerminar() {
        h.removeCallbacks(pulso);
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        entradaClave = null;
        entradaNombre = null;
        Avisos.quitarEntrada(this);
        if (!Estado.activa(this)) {
            Entradas.soltar(this);
            Estado.evento(this, id, "fin", null, 0);
            cerrarServicio();
        }
        // Si sigue activa, el motor paró por el apagado del teléfono: el
        // servicio queda como está y al encender retoma.
    }

    private void cerrarServicio() {
        h.removeCallbacks(reintentar);
        conMicrofono = false;
        Avisos.quitarAlerta(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        stopSelf();
    }

    /** Deslizaron la app fuera de recientes: en algunos teléfonos eso mata el proceso. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        if (Estado.activa(this)) Vigia.pronto(this, 1_500);
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        detener = true;
        try {
            getSystemService(android.media.AudioManager.class).unregisterAudioDeviceCallback(alCambiarDispositivos);
        } catch (Exception ignorada) {
        }
        Entradas.soltar(this);
        conMicrofono = false;
        h.removeCallbacksAndMessages(null);
        try {
            unregisterReceiver(apagado);
        } catch (Exception ignorada) {
        }
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (Estado.activa(this)) {
            Estado.evento(this, id, "cortada", "Android cerró el servicio", 0);
            Vigia.pronto(this, 2_000);
        }
        super.onDestroy();
    }
}
