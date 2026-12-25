# Publicar una versión

Sólo cuando Isaías lo pide. El botón «Descargar APK» del portfolio y el README apuntan a `releases/latest/download/grabadora.apk`: baja siempre el del último release, **si el archivo se llama exactamente así**.

1. Subir la versión en `package.json` y en `android/app/build.gradle` (`versionName`, y `versionCode`, que siempre sube).
2. `./build-apk.sh`: deja `grabadora.apk` firmado en la raíz y revisa la firma.
3. Probarlo en el teléfono ([[probar]]).
4. Commit y push de `main`.
5. `gh release create v<versión> grabadora.apk --title "Grabadora <versión>" --notes "…"`, con las novedades en palabras de quien la usa.
6. Bajar el APK desde el enlace, sin sesión, y ver que sea el mismo.

## La firma y el identificador

- La clave es `android/grabadora.keystore`, con su contraseña en `android/keystore.properties`. Los dos están ignorados por git. **Sin esa clave no se puede actualizar ninguna app ya instalada**: habría que desinstalar, y ahí se pierden las grabaciones.
- El identificador es `com.grabadora.grabadora` desde la 1.1. El código sigue en `com.grabadora.app`, y no hace falta que coincidan. No cambiarlo: Android la tomaría como otra app.
