# Grabadora

Grabadora de voz para Android que no se detiene hasta que la parás vos: React + Vite + Capacitor en `src/`, y la grabación en Java nativo, en `android/…/nucleo/`. Todo en español rioplatense: código, comentarios, commits y respuestas.

La memoria del proyecto es la carpeta `cerebro-grabadora/` (bóveda de Obsidian, versionada en git). Esto se carga siempre:

@cerebro-grabadora/Inicio.md
@cerebro-grabadora/Estado.md

## Usar el cerebro

- Antes de explorar el código, leé la nota que corresponda según la tabla de arriba. Cómo está armado el blindaje, y qué se probó, está en `README.md`: el cerebro no lo repite.
- Si una nota contradice al código, vale el código: corregí la nota.

## Guardar en el cerebro

**Siempre, en cada tarea, sin que lo pidan.** Todo lo que se aprende del proyecto va en `cerebro-grabadora/`, nunca en `~/.claude`.

1. **Nota del tema**: qué cambió, trampas, decisiones con su porqué, preferencias de Isaías. Reescribí lo viejo en vez de agregar abajo.
2. **`cerebro-grabadora/Estado.md`**: versiones y pendientes. Corto: se carga en cada chat.
3. **`cerebro-grabadora/bitacora/AAAA-MM.md`**: una entrada breve por tanda de trabajo.

- No guardes lo que ya dice el código, el README o git.
- Nota nueva: un tema por archivo, nombre en minúsculas con guiones, enlaces `[[nombre]]`, y su fila en `Inicio.md`.
- El cerebro va en el mismo commit que el código. Si queda sin subir a GitHub, avisá.

## Reglas que no se rompen

- **El repo es público**: ni claves, ni datos privados, ni rutas de servidores. Lo que es sólo de la compu principal está en `CLAUDE.local.md`, que no se sube.
- **`Estado.activa` sólo la pone en falso el botón de detener.** Es la regla de oro de la app: nada más puede cortar una grabación.
- **No desinstalar la app de un teléfono sin preguntar**: las grabaciones viven adentro y se borran.
- **Nunca `am force-stop` en el teléfono de Isaías**: apaga el guardián, y hay que prenderlo a mano.
- La firma y el `applicationId` no se cambian: con otros, no se actualiza encima ([[publicar-version]]).
- Subir a GitHub, sólo si Isaías lo pide.
