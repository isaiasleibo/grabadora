package com.grabadora.app.nucleo;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.os.Build;
import android.util.Log;

import java.util.ArrayList;
import java.util.List;

/**
 * Las entradas de audio: cuáles hay, cuál usa Android por su cuenta, y cómo
 * hacer que el grabador use la que eligió el usuario.
 *
 * Cada entrada se identifica con una "clave" (tipo + dirección) en vez del id
 * de Android, porque el id cambia cada vez que algo se desconecta y vuelve.
 * La elección se guarda en Estado; "auto" (o nada) es dejar que elija Android.
 */
public final class Entradas {

    private static final String TAG = "Grabadora";
    public static final String AUTO = "auto";

    private Entradas() {}

    /** Las que sirven para grabar voz. Lo demás (llamada, radio, eco, audio interno) no. */
    private static boolean sirve(AudioDeviceInfo d) {
        switch (d.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_MIC:
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
            case AudioDeviceInfo.TYPE_USB_DEVICE:
            case AudioDeviceInfo.TYPE_USB_HEADSET:
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
            case 26: // TYPE_BLE_HEADSET (Android 12+)
                return true;
            default:
                return false;
        }
    }

    public static String clave(AudioDeviceInfo d) {
        String dir = Build.VERSION.SDK_INT >= 28 ? d.getAddress() : "";
        return d.getType() + ":" + (dir == null ? "" : dir);
    }

    public static String nombre(AudioDeviceInfo d) {
        String dir = Build.VERSION.SDK_INT >= 28 ? d.getAddress() : "";
        String producto = d.getProductName() == null ? "" : d.getProductName().toString();
        switch (d.getType()) {
            case AudioDeviceInfo.TYPE_BUILTIN_MIC:
                if ("back".equalsIgnoreCase(dir)) return "Micrófono del teléfono (atrás)";
                if ("bottom".equalsIgnoreCase(dir)) return "Micrófono del teléfono (abajo)";
                if ("top".equalsIgnoreCase(dir)) return "Micrófono del teléfono (arriba)";
                return "Micrófono del teléfono";
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                return "Auriculares con cable";
            case AudioDeviceInfo.TYPE_USB_DEVICE:
            case AudioDeviceInfo.TYPE_USB_HEADSET:
                return producto.isEmpty() ? "Micrófono USB" : producto + " (USB)";
            case AudioDeviceInfo.TYPE_BLUETOOTH_SCO:
            case 26:
                return (producto.isEmpty() ? "Auriculares" : producto) + " (Bluetooth)";
            default:
                return producto.isEmpty() ? "Entrada " + d.getType() : producto;
        }
    }

    public static List<AudioDeviceInfo> listar(Context c) {
        List<AudioDeviceInfo> r = new ArrayList<>();
        AudioManager am = c.getSystemService(AudioManager.class);
        List<String> vistas = new ArrayList<>();
        for (AudioDeviceInfo d : am.getDevices(AudioManager.GET_DEVICES_INPUTS)) {
            if (!sirve(d)) continue;
            String k = clave(d);
            if (vistas.contains(k)) continue; // Android a veces repite una entrada
            vistas.add(k);
            r.add(d);
        }
        return r;
    }

    /**
     * La que usa Android si no se le pide otra: los auriculares (con cable o USB)
     * si están enchufados, después un micrófono USB, y si no el del teléfono de
     * abajo. El Bluetooth solo entra en una llamada, así que no es la de grabar.
     */
    public static AudioDeviceInfo predeterminada(List<AudioDeviceInfo> todas) {
        int[] orden = { AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE };
        for (int tipo : orden) for (AudioDeviceInfo d : todas) if (d.getType() == tipo) return d;
        AudioDeviceInfo primera = null;
        for (AudioDeviceInfo d : todas) {
            if (d.getType() != AudioDeviceInfo.TYPE_BUILTIN_MIC) continue;
            if (Build.VERSION.SDK_INT >= 28 && "bottom".equalsIgnoreCase(d.getAddress())) return d;
            if (primera == null) primera = d;
        }
        return primera;
    }

    public static AudioDeviceInfo buscar(Context c, String clave) {
        if (clave == null || AUTO.equals(clave)) return null;
        for (AudioDeviceInfo d : listar(c)) if (clave.equals(clave(d))) return d;
        return null;
    }

    private static boolean esBluetooth(AudioDeviceInfo d) {
        return d != null && (d.getType() == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || d.getType() == 26);
    }

    /**
     * Le pide al grabador que use la entrada elegida. Se puede llamar con la
     * grabación andando: Android cambia de micrófono sin cortar.
     *
     * El micrófono Bluetooth necesita además abrir el canal de "llamada" de los
     * auriculares (es el único por el que mandan voz); mientras tanto, lo que
     * suene en el teléfono también puede salir por ellos.
     *
     * Devuelve false si la elegida no está conectada (queda la de Android).
     */
    static boolean aplicar(Context c, AudioRecord rec) {
        AudioManager am = c.getSystemService(AudioManager.class);
        String elegida = Estado.entrada(c);
        AudioDeviceInfo d = buscar(c, elegida);
        try {
            if (esBluetooth(d) && Build.VERSION.SDK_INT >= 31) {
                AudioDeviceInfo salida = null;
                for (AudioDeviceInfo o : am.getAvailableCommunicationDevices()) {
                    if (esBluetooth(o) || o.getType() == 27 /* BLE_SPEAKER */) {
                        if (Build.VERSION.SDK_INT < 28 || o.getAddress().equals(d.getAddress())) salida = o;
                    }
                }
                if (salida != null) am.setCommunicationDevice(salida);
            } else if (Build.VERSION.SDK_INT >= 31) {
                am.clearCommunicationDevice();
            }
        } catch (Exception e) {
            Log.w(TAG, "canal bluetooth", e);
        }
        if (rec != null) {
            try {
                rec.setPreferredDevice(d); // null = la que elija Android
            } catch (Exception e) {
                Log.w(TAG, "entrada preferida", e);
            }
        }
        return d != null || elegida == null || AUTO.equals(elegida);
    }

    /** Al detener: soltar el canal Bluetooth si se había abierto. */
    static void soltar(Context c) {
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                c.getSystemService(AudioManager.class).clearCommunicationDevice();
            } catch (Exception ignorada) {
            }
        }
    }
}
