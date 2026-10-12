"""Genera el logo de la app: íconos del lanzador (adaptativo + PNG viejos) y el de notificación.

Diseño: fondo oscuro de la app, círculo rojo de "grabando" con un anillo tenue
y una onda de sonido blanca adentro. Correr: python3 recursos/logo.py
"""
import re
from pathlib import Path
from PIL import Image, ImageDraw

RES = Path(__file__).resolve().parent.parent / "android/app/src/main/res"
FONDO = "#0E1215"
ROJO = "#FF4D4F"
# Onda: (desplazamiento x, alto) en dp sobre el lienzo de 108 del ícono adaptativo.
# ESCALA achica todo el dibujo: launchers como HyperOS recortan poco el ícono
# adaptativo, y a tamaño completo el círculo llenaba todo el ícono.
ESCALA = 0.82
BARRAS = [(dx * ESCALA, h * ESCALA) for dx, h in [(-14, 12), (-7, 24), (0, 34), (7, 22), (14, 14)]]
ANCHO_BARRA = 4.5 * ESCALA
R_ANILLO = 36 * ESCALA
R_CIRCULO = 30 * ESCALA
C = 54


def vector(nombre, cuerpo, lado=108, tinte=None):
    t = f'\n    android:tint="{tinte}"' if tinte else ""
    (RES / "drawable" / nombre).write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
        f'    android:width="{lado}dp" android:height="{lado}dp"\n'
        f'    android:viewportWidth="{lado}" android:viewportHeight="{lado}"{t}>\n'
        + re.sub(r"\d+\.\d{3,}", lambda m: f"{float(m[0]):.2f}", cuerpo)
        + "</vector>\n"
    )


def circulo(cx, cy, r):
    return f"M{cx - r},{cy} a{r},{r} 0 1,0 {2 * r},0 a{r},{r} 0 1,0 {-2 * r},0 Z"


def onda(cx=C, cy=C, escala=1.0):
    return " ".join(
        f"M{cx + dx * escala},{cy - h * escala / 2} L{cx + dx * escala},{cy + h * escala / 2}"
        for dx, h in BARRAS
    )


def barras_xml(color, escala=1.0, cx=C, cy=C):
    return (
        f'    <path android:pathData="{onda(cx, cy, escala)}" android:strokeColor="{color}"\n'
        f'        android:strokeWidth="{ANCHO_BARRA * escala}" android:strokeLineCap="round"/>\n'
    )


def vectores():
    vector("ic_launcher_foreground.xml",
           f'    <path android:pathData="{circulo(C, C, R_ANILLO)}" android:strokeColor="{ROJO}"\n'
           f'        android:strokeAlpha="0.35" android:strokeWidth="{2.5 * ESCALA}"/>\n'
           f'    <path android:pathData="{circulo(C, C, R_CIRCULO)}" android:fillColor="{ROJO}"/>\n'
           + barras_xml("#FFFFFF"))
    # Íconos temáticos (Android 13+): solo la silueta, el sistema la pinta.
    vector("ic_launcher_monochrome.xml",
           f'    <path android:pathData="{circulo(C, C, R_CIRCULO)}" android:strokeColor="#FFFFFF" android:strokeWidth="{4 * ESCALA}"/>\n'
           + barras_xml("#FFFFFF"))
    # Notificación: 24dp, blanco puro (Android la tiñe).
    e = 24 / 66
    vector("ic_stat_grabando.xml",
           f'    <path android:pathData="{circulo(12, 12, 11)}" android:strokeColor="#FFFFFF" android:strokeWidth="2"/>\n'
           + barras_xml("#FFFFFF", e * 1.05 / ESCALA, 12, 12), lado=24)


def mezcla(a, b, t):
    """El color a con opacidad t sobre b (PIL no mezcla al dibujar)."""
    ca = [int(a[i:i + 2], 16) for i in (1, 3, 5)]
    cb = [int(b[i:i + 2], 16) for i in (1, 3, 5)]
    return tuple(round(x * t + y * (1 - t)) for x, y in zip(ca, cb))


def png(lado, redondo):
    """El ícono viejo (cuadrado, redondo) o, con redondo=None, solo el dibujo sin fondo."""
    k = 4  # sobremuestreo para bordes suaves
    s = lado * k
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if redondo is None:
        pass
    elif redondo:
        d.ellipse((0, 0, s - 1, s - 1), fill=FONDO)
    else:
        d.rounded_rectangle((0, 0, s - 1, s - 1), radius=s * 0.2, fill=FONDO)
    u = s / 72  # el ícono viejo muestra los 72dp centrales del lienzo de 108

    def p(v):
        return (v - 18) * u

    anillo, r = R_ANILLO, R_CIRCULO
    d.ellipse((p(C - anillo), p(C - anillo), p(C + anillo), p(C + anillo)),
              outline=mezcla(ROJO, FONDO, 0.35), width=round(2.5 * ESCALA * u))
    d.ellipse((p(C - r), p(C - r), p(C + r), p(C + r)), fill=ROJO)
    w = ANCHO_BARRA * u
    for dx, h in BARRAS:
        x = p(C + dx)
        y0, y1 = p(C - h / 2), p(C + h / 2)
        d.rounded_rectangle((x - w / 2, y0 - w / 2, x + w / 2, y1 + w / 2), radius=w / 2, fill="white")
    return img.resize((lado, lado), Image.LANCZOS)


def splash():
    """
    La pantalla de arranque de los Android viejos: el logo en el medio del fondo.
    Del tamaño de una pantalla, porque Android la estira para llenarla. (Desde
    Android 12 la arma el sistema con el ícono y el color de styles.xml.)
    """
    for carpeta, k in {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
        for orient, (w, h) in (("port", (480, 800)), ("land", (800, 480))):
            px = (round(w * k), round(h * k))
            img = Image.new("RGBA", px, FONDO)
            lado = round(min(px) * 0.4)
            img.alpha_composite(png(lado, None), ((px[0] - lado) // 2, (px[1] - lado) // 2))
            img.save(RES / f"drawable-{orient}-{carpeta}" / "splash.png")
    img = Image.new("RGBA", (480, 800), FONDO)
    img.alpha_composite(png(192, None), ((480 - 192) // 2, (800 - 192) // 2))
    img.save(RES / "drawable" / "splash.png")


def main():
    splash()
    vectores()
    for carpeta, lado in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
        dir_ = RES / f"mipmap-{carpeta}"
        png(lado, False).save(dir_ / "ic_launcher.png")
        png(lado, True).save(dir_ / "ic_launcher_round.png")
        (dir_ / "ic_launcher_foreground.png").unlink(missing_ok=True)
    png(512, False).save(Path(__file__).parent / "logo-512.png")
    (RES / "drawable-v24/ic_launcher_foreground.xml").unlink(missing_ok=True)
    (RES / "values/ic_launcher_background.xml").write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
        f'    <color name="ic_launcher_background">{FONDO}</color>\n</resources>\n')
    adaptativo = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_launcher_background"/>\n'
        '    <foreground android:drawable="@drawable/ic_launcher_foreground"/>\n'
        '    <monochrome android:drawable="@drawable/ic_launcher_monochrome"/>\n'
        '</adaptive-icon>\n')
    for n in ("ic_launcher.xml", "ic_launcher_round.xml"):
        (RES / "mipmap-anydpi-v26" / n).write_text(adaptativo)


main()
