# Reproducir

Cada grabación son partes de 30 minutos en `.aac` (ADTS), que se escuchan como un solo audio.

- **Es nativo** (`Reproductor.java`) porque el servidor local de Capacitor no sabe dar un pedazo del medio de un archivo, y sin eso no se puede saltar.
- **No usa `seekTo`**: en algunos teléfonos se cuelga con `.aac`. En ADTS cada cuadro es independiente, así que se abre el archivo desde el byte donde empieza el cuadro buscado. Es exacto, a 32 ms.
- **La duración sale de contar cuadros**, 1024 muestras cada uno.
- **No confiar en `isPlaying()`**: entre una parte y la siguiente da falso un instante, y la pantalla creía que se había parado. Se guarda lo que se pidió.
- Las partes sin ningún cuadro se saltean: no se pueden abrir y cortaban todo ahí.
- **La pantalla se adelanta** (`lib/reproductor.js`): muestra el resultado al tocar, y cada orden lleva un número. Lo que contesta lo nativo a una orden vieja se descarta; si no, la posición volvía para atrás sola.
- La barra de posición está hecha a mano: el `<input type="range">` del WebView no siempre toma los arrastres.
