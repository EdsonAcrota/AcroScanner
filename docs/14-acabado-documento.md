# M11 · Acabado documento

Nuevo acabado en el paso «Elige el acabado». Sirve para fotos de oficios y
resoluciones con sombras, papel amarillento y sellos azules.

## Qué hace

1. **Fondo blanco parejo.** Para cada canal (R, G, B) se calcula la «foto del
   papel vacío»: se reduce la imagen (a la mitad, como mucho 800 px de lado),
   se dilata 7×7 para borrar el texto, se aplica una mediana del tamaño de la
   doceava parte del lado mayor (máximo 255) y un desenfoque gaussiano. Luego
   cada canal se divide entre ese fondo (`canal / fondo × 255`). El papel queda
   en 255 y la tinta conserva su color.
2. **Niveles + gamma.** `salida = clip((v − negro) / (blanco − negro), 0, 1) ^ gamma × 255`.
3. **Saturación** ×1.1 en toda la imagen, o solo en los azules (tono 100–130).
4. **Nitidez.** `(1 + s)·imagen − s·desenfoque(σ = 1)`, con s = 0.4.

En **B/N** se cambian los pasos 3 y 4 por un umbral adaptativo gaussiano
(bloque 25, C = 12).

## Ajustes en pantalla

| Ajuste | Por defecto | Rango |
|---|---|---|
| Punto negro | 90 | 0–160 |
| Punto blanco | 232 | 150–255 |
| Gamma | 1.35 | 0.5–2.5 |
| Saturación | 1.1 (1.5 con «solo azul») | 1–2 |
| Nitidez del acabado | 1.4 / −0.4 | 0–1 |

«Valores por defecto» los restaura; «Deshacer» y «Ver original» funcionan igual
que con las demás mejoras.

## Rendimiento

La vista previa se procesa a 1400 px como máximo y el archivo a tamaño
completo. El fondo siempre se calcula a 800 px como mucho, así que la parte más
pesada (la mediana grande) cuesta lo mismo con una foto de 12 MP. En el
contenedor, exportar una hoja de 1700 px tarda unos 0,3 s.

## Código

- `src/vision/finish.ts`: versión probada (`finish.test.ts`, con OpenCV.js real).
- `src/workers/cv.worker.ts`: copia entre `// <acabado-documento>`; una prueba
  verifica que sea idéntica.

![Antes y después](capturas/m11-acabado-antes-despues.png)
![Solo azul y B/N](capturas/m11-acabado-azul-y-bn.png)
