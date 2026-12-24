# Grabadora

Grabadora de voz para Android (Capacitor + React) que no se detiene hasta que la
pares vos: sigue con la pantalla apagada, con la app cerrada, si Android la mata,
si se cae, si se actualiza y si reiniciás el teléfono.

## Instalarla

Bajá `grabadora.apk` de la [última versión](https://github.com/isaiasleibo/grabadora/releases/latest)
en un Android 7 o más nuevo y abrilo (la primera vez, Android pide permiso para
instalar desde ahí).

## Compilarla

```
npm install
./build-apk.sh                # deja grabadora.apk firmado en la raíz
adb install -r grabadora.apk  # con el teléfono por USB
```

Después de instalar: abrila y completá **Ajustes → Blindaje** hasta que diga
"Todo prendido". Cada ítem explica qué hace y tiene el botón que lleva al ajuste.

## Cómo está armada

```
src/                       interfaz (React, un solo index.html)
android/…/nucleo/
  GrabadoraService.java    el motor: micrófono → AAC → archivos .aac (ADTS)
  Estado.java              "hay que grabar" + rutas; sobrevive a todo
  Canal.java               puerta entre la interfaz y el proceso del grabador
  Reanimar.java            volver a grabar desde segundo plano
  Lanzador.java            pantalla invisible de 1 s para recuperar el micrófono
  Arranque.java            al encender el teléfono / al actualizar la app
  Vigia.java, VigiaJob.java  vigías: alarma cada 1 min + job cada 15 min
  Guardian.java            servicio de accesibilidad (opcional) que hace de vigía
  GrabadoraPlugin.java     métodos para la interfaz
  Avisos.java              notificaciones
```

La única forma de que la app deje de grabar es mantener apretado 2 segundos
el botón rojo de detener, que pone `activa = false`. Mientras siga en `true`, todos los
mecanismos de abajo trabajan para que vuelva a grabar.

**Pausar / Reanudar** se hace solo desde la app (la notificación no tiene
botones). En pausa el servicio sigue vivo con el micrófono abierto, así que el
blindaje sigue andando y reanudar es instantáneo, pero no se escribe nada. La
pausa se guarda en `Estado` (sobrevive a que Android mate el proceso), la
notificación pasa a decir **"Grabación en pausa"** y el reloj no cuenta el
tiempo pausado.

## La interfaz

Estilo iPhone, con los mismos valores que Contame (`src/styles.css`). Tres
pestañas (Grabar, Grabaciones, Ajustes) y todo lo demás en hojas que suben desde
abajo. Las piezas compartidas (hoja, alerta, grupo, fila) están en `src/ui.jsx`.

**NoteX es opcional**: se conecta en Ajustes con la API key. Sin conectarlo no
aparece en ninguna otra pantalla (ni filtro, ni etiquetas) ni se le consulta nada.

**Notificaciones** (Ajustes): la de "Entrada de sonido" y la de "se frenó" se
prenden y apagan en la app. La fija de "Grabando" la exige Android: solo se oculta
desde sus ajustes (la fila lleva ahí), y ocultarla no corta la grabación.

## Qué la protege de qué

| Qué puede pasar | Qué hace la app |
|---|---|
| Pantalla apagada, app en segundo plano | Servicio en primer plano de tipo micrófono + wake lock sin límite de tiempo |
| Se cae la interfaz o el WebView (o Android actualiza el WebView) | El grabador corre en otro proceso (`:grabadora`); la interfaz se rearma sola |
| Se cae el micrófono o el códec, o el disco da error | El motor se rearma solo, con espera creciente (máx. 15 s) y sin rendirse |
| El motor queda trabado dentro del sistema | A los 90 s sin señales, reinicia el proceso y la alarma lo relanza |
| Android mata el proceso | `START_STICKY` + alarma desde `onDestroy`/`onTaskRemoved` + vigía cada 1 min + job cada 15 min + guardián cada 10 s desde el otro proceso |
| Error de código no capturado | El manejador de cuelgues deja una alarma que la relanza a los 3 s |
| Reinicio del teléfono | `LOCKED_BOOT_COMPLETED`/`BOOT_COMPLETED` → Lanzador. Los datos están en almacenamiento de dispositivo, así que retoma incluso antes de poner el PIN |
| Android 14+ no deja abrir el micrófono desde segundo plano | El servicio queda vivo como "uso especial", abre el Lanzador (que la pone al frente 1 s) y, si tampoco puede, deja una notificación que suena: un toque y retoma |
| Se corta la luz o la batería de golpe | Formato ADTS: cada cuadro es independiente y se sincroniza al disco cada 5 s. Se pierden como mucho 5 s |
| Llamada u otra app toma el micrófono | Detecta el silencio absoluto; con el guardián prendido cambia a la fuente `VOICE_RECOGNITION`, que sí oye durante las llamadas |
| Se actualiza la app | `MY_PACKAGE_REPLACED` → retoma |
| Deslizás la notificación (Android 14+) | La vuelve a mostrar cada minuto |
| Poco espacio | Avisa en la notificación desde 300 MB libres |

Cada corte queda registrado (`eventos.jsonl`), y la app muestra por grabación
cuántos cortes hubo y cuánto tiempo quedó sin grabar.

## Probado en un Xiaomi con HyperOS (Android 16), con todo el blindaje prendido

| Prueba | Resultado |
|---|---|
| Pantalla apagada + reposo profundo forzado + ahorro de batería | No dejó de grabar |
| Matar la interfaz | La grabación ni se enteró |
| Matar el grabador (bloqueado, pantalla apagada) | Vuelve en 3–4 s |
| Matarla 8 veces seguidas | Vuelve siempre, en 3–12 s |
| Actualizar la app encima mientras graba | Vuelve en 4–6 s |
| Reiniciar el teléfono | Vuelve a grabar **antes de poner el PIN**, ~1 min después de reiniciar |
| "Limpiar todo" en recientes (con candado) | Ni se enteró |
| "Forzar detención" | No vuelve sola (Android no lo permite); al abrir la app retoma en 3 s |
| Detener con el botón | Nada la vuelve a arrancar |

Audio exportado: AAC 32 kHz mono válido, sin errores al decodificar.

## Lo que ninguna app puede evitar

- **"Forzar detención"** en los ajustes de Android, o desinstalar: Android cancela
  alarmas y jobs y no deja que nada la despierte hasta que la abras de nuevo
  (al abrirla retoma sola). Además **apaga el guardián de accesibilidad**: hay
  que volver a prenderlo desde Ajustes → Blindaje.
- Mientras el teléfono está apagado, no graba (retoma al encender).
- El indicador verde del micrófono y la notificación fija aparecen siempre: es
  una exigencia de Android para usar el micrófono en segundo plano.
- El bloqueo de micrófono de Android (ajustes rápidos) le entrega silencio a
  todas las apps. La app lo detecta y lo avisa en la notificación.

## Archivos

- Ocupa unos 16 MB por hora (32 kbps), unos 385 MB por día.
- Se guardan dentro de la app, en partes de 30 minutos. **Si desinstalás la app se
  borran**: usá "Guardar en Música" (copia a `Música/Grabadora`) o "Compartir".
- Como retoma antes de desbloquear el teléfono, las grabaciones están en el
  almacenamiento "de dispositivo": cifrado, pero accesible antes de poner el PIN.
- La clave de firma es `android/grabadora.keystore` (contraseña en
  `android/keystore.properties`). Guardala: sin ella, las actualizaciones no se
  instalan encima.
