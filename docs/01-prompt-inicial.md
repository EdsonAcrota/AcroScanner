# Prompt inicial

```text
Contexto: quiero una app web/PWA para escanear documentos.

Paso 1 — Plan: propón stack, arquitectura, fases y esfuerzo; incluye cómo harás OCR, PDF buscable, PWA offline y sincronización multidispositivo. Espera mi aprobación antes de codificar.

Paso 2 — Construye por fases:
1) captura de cámara/imagen, detección de bordes y recorte con corrección de perspectiva;
2) filtros de mejora (color, blanco y negro, grises, iluminación);
3) OCR, PDF multipágina/JPG y búsqueda de texto;
4) biblioteca de documentos/carpetas y sincronización entre dispositivos.

Restricciones: código, assets, nombre y logo propios; marca propia. Cambios acotados a la fase en curso.
Hecho cuando: una foto real de una hoja torcida se detecta, endereza, filtra y exporta como PDF buscable; la PWA funciona offline tras la primera carga; build y pruebas e2e pasan con <comando de build y test>.
```

## Actualización de alcance (2026-12-10)

El entregable debe ser **web y también APK Android**. Se mantiene una sola base de código web/PWA y se empaqueta como APK mediante un contenedor nativo (cámara y almacenamiento del dispositivo). El APK debe instalar y funcionar sin conexión, y la web debe seguir disponible como PWA.
