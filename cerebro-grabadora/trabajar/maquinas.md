# Máquinas

Para compilar: JDK 21, el SDK de Android y la clave de firma ([[publicar-version]]). Dónde está guardada la clave lo dice `CLAUDE.local.md`, sólo en la compu principal: el repo es público.

**La copia automática**: todas las noches se guarda lo que hay en `main` de GitHub. Lo que no se subió no tiene copia, y reescribir `main` la traba.

## Arrancar en una compu nueva

1. Clonar el repo y `npm install`.
2. Para la interfaz alcanza con `npm run dev`.
3. Para el APK, traer la clave a `android/`. **No generar otra.**

Para ver el cerebro en Obsidian: «Abrir carpeta como bóveda» y elegir `cerebro-grabadora/`.
