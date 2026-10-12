#!/bin/bash

# Compila la app Android (Capacitor) y deja el APK firmado en la raíz del
# proyecto, listo para pasar al teléfono e instalar.
#
# Requiere: JDK 21, el SDK de Android y, la primera vez, internet para que
# Gradle baje sus dependencias.

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

OUTPUT_NAME="grabadora.apk"
: "${ANDROID_HOME:=$HOME/Android/Sdk}"
export ANDROID_HOME

echo "================================"
echo "   Grabadora - APK"
echo "================================"
echo ""

if [[ ! -d "$ANDROID_HOME" ]]; then
    echo "Error: no encuentro el SDK de Android en $ANDROID_HOME"
    echo "Instalalo o exportá ANDROID_HOME apuntando a donde esté."
    exit 1
fi

# La clave de firma NO viaja en el repo. La primera vez se crea con:
#
#   keytool -genkeypair -v -keystore android/grabadora.keystore -alias grabadora \
#           -keyalg RSA -keysize 2048 -validity 10000
#
# y se anota en android/keystore.properties (storeFile, storePassword, keyAlias,
# keyPassword). Guardala en un lugar seguro: sin ella, las actualizaciones no se
# instalan encima de la app que ya está.
KEYSTORE="android/$(grep -E '^storeFile=' android/keystore.properties 2>/dev/null | cut -d= -f2-)"
if [[ ! -f android/keystore.properties || ! -f "$KEYSTORE" ]]; then
    echo "Error: falta la clave para firmar ($KEYSTORE)."
    echo "Creala como dice el comentario de arriba de este script."
    exit 1
fi

# Gradle lee la ruta del SDK de acá, y este archivo no viaja con el proyecto.
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > android/local.properties

echo "Compilando la web..."
npm run build
echo ""

echo "Copiando la web al proyecto Android..."
npx cap sync android
echo ""

echo "Compilando el APK (la primera vez tarda: Gradle baja todo)..."
(cd android && ./gradlew assembleRelease)
echo ""

APK="android/app/build/outputs/apk/release/app-release.apk"
if [[ ! -f "$APK" ]]; then
    echo "Error: no se generó $APK"
    exit 1
fi

cp "$APK" "$OUTPUT_NAME"

# Chequeo de que quedó firmado: un APK sin firma no se puede instalar.
APKSIGNER=$(ls "$ANDROID_HOME"/build-tools/*/apksigner 2>/dev/null | tail -1)
if [[ -n "$APKSIGNER" ]]; then
    echo "Verificando la firma..."
    "$APKSIGNER" verify "$OUTPUT_NAME"
    echo "  OK, está firmado"
    echo ""
fi

echo "================================"
echo "   APK listo"
echo "================================"
echo ""
echo "Archivo: $OUTPUT_NAME"
echo "Tamaño: $(du -h "$OUTPUT_NAME" | cut -f1)"
echo ""
echo "Pasalo al teléfono y abrilo desde Archivos para instalarlo."
echo "O, con el teléfono conectado por USB:  adb install -r grabadora.apk"
echo "Después abrila y completá la sección Blindaje."
echo ""
