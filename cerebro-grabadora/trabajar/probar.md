# Probar

- **La interfaz, en la compu**: `npm run dev`. En el navegador hay un simulacro con grabaciones inventadas (`src/lib/grabadora.js`). Con `?notex` en la dirección arranca con NoteX conectado.
- **La grabación, sólo en un teléfono de verdad.** Ni el navegador ni un emulador dicen si sobrevive a que Android la mate. Lo que se probó y cómo salió está en el `README.md`: si se toca el blindaje, repetir esa tabla.

## En el teléfono de Isaías

- `./build-apk.sh` y `adb install -r grabadora.apk`, siempre encima.
- **Se puede instalar aunque esté grabando**: lo dijo él, «es la idea de probarlo». Tiene que retomar sola en unos segundos.
- **Nunca `am force-stop`**: apaga el guardián, y hay que volver a prenderlo a mano en Ajustes → Blindaje.
- **Nunca desinstalar sin preguntar**: borra las grabaciones.
- No escuchar ni copiar sus grabaciones.
