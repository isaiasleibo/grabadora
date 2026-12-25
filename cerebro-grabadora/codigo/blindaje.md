# El blindaje

Qué protege de qué, y qué se probó, está en el `README.md`. Acá, lo que hay que tener en cuenta para tocarlo.

- **`Estado.activa` sólo la apaga el botón de detener.** Se guarda con `commit` y no con `apply`: tiene que estar en el disco antes de seguir.
- **`Estado` vive en el almacenamiento «de dispositivo»**, que se lee antes de poner el PIN. Mover algo al común rompe que retome al reiniciar.
- **Android no avisa cuál puerta cierra.** `Reanimar` prueba las dos a la vez, el Lanzador y el servicio directo. No sacar una porque «con la otra alcanza»: depende del teléfono y de la versión.
- **El guardián corre en el proceso de la interfaz**, a propósito: si matan al grabador, sigue vivo y lo levanta. Es un servicio de accesibilidad que no lee nada de la pantalla.
- **Bluetooth**: los auriculares sólo mandan voz por el canal de llamada. Mientras está abierto, lo que suene en el teléfono también puede salir por ellos. Al detener hay que soltarlo.
- **Los ajustes propios de Xiaomi no se pueden leer**: por eso en Blindaje los marca a mano quien usa la app.
- Las entradas de sonido se guardan por tipo y dirección, no por el número de Android: cambia cada vez que algo se desconecta.
