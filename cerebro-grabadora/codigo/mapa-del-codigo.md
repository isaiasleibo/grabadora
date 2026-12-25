# Mapa del código

El motor y los archivos de `nucleo/` están explicados en el `README.md`, «Cómo está armada». Acá, el resto.

| Qué | Dónde |
|---|---|
| Las tres pestañas y lo compartido (qué hoja está abierta, qué suena) | `src/App.jsx` |
| Grabar: reloj, botones, detener manteniendo | `src/Grabar.jsx`, `src/Onda.jsx` |
| La lista, por día | `src/Grabaciones.jsx` |
| Una grabación abierta, con sus cortes y pausas | `src/Ficha.jsx` |
| Los ajustes del teléfono que la protegen | `src/Blindaje.jsx` |
| Por dónde entra el sonido | `src/Entradas.jsx`, `Entradas.java` |
| Hoja, alerta, grupo, fila | `src/ui.jsx` |
| Hablar con lo nativo, y el simulacro del navegador | `src/lib/grabadora.js` |
| La intro del logo | `index.html` |

**Dos procesos**: el grabador vive en `:grabadora` y la interfaz en el otro. Cada uno tiene su copia de las variables y de las preferencias, así que **lo que toca la grabación pasa siempre por `Canal`**. Leer `Estado` directo desde la interfaz da datos viejos.
