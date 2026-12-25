# Diseño

Estilo iPhone, con las piezas de otra app de Isaías, Contame. Los colores están arriba de todo en `src/styles.css`.

- **Oscuro tirando a gris, no negro puro, y colores sobrios**: lo pidió Isaías.
- **Cada color dice algo**: azul, lo que se toca; rojo, sólo grabando, borrar o algo que salió mal; verde, listo; naranja, para mirar.
- Tres pestañas, y todo lo demás en hojas que suben desde abajo. Atrás cierra de a una.
- Las hojas van en un portal: las pestañas se animan con `transform`, y ahí adentro un `position: fixed` se mide contra la pestaña.
- Lo que scrollea se difumina antes de la barra de abajo.
- **Intro**: el logo se anima en `index.html`, fuera de React. Empieza igual al splash de Android.

## Que no se trabe

- Mientras graba se pregunta el estado cada 150 ms, pero React sólo dibuja si cambió algo que se ve. El volumen va directo a la onda.
- La onda dibuja a ritmo parejo aunque las muestras lleguen de a tandas, y sus barras viven en `App`: al volver a la pestaña ya está llena.
- Las filas de la lista van con `memo`: mientras algo suena, la posición cambia cuatro veces por segundo.
- Los formateadores de fecha se arman una sola vez. `toLocaleDateString` arma uno por llamada, y con cien grabaciones eso solo trababa el cambio de pestaña.
- Capacitor atiende el plugin en **un solo hilo**: lo que tarda (internet, copiar audios) va aparte en `GrabadoraPlugin`. Si no, cualquier botón espera.
