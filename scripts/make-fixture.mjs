import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const paragraph = [
  "La curacion de documentos conserva la memoria de una",
  "organizacion. Un escaner debe reproducir cada pagina con",
  "fidelidad, corregir la perspectiva y mantener el texto",
  "seleccionable para que pueda buscarse despues.",
  "AcroScanner procesa las imagenes en el dispositivo.",
  "Este informe resume las pruebas de la version 0.2.",
];

const lines = paragraph
  .map(
    (line, index) =>
      `<text x="120" y="${340 + index * 52}" font-family="Georgia, serif" font-size="26" fill="#2b3531">${line}</text>`,
  )
  .join("\n");

const svg = `<svg width="1600" height="1200" xmlns="http://www.w3.org/2000/svg">
  <rect width="1600" height="1200" fill="#39443f"/>
  <g transform="translate(800 600) rotate(-7) translate(-410 -520)">
    <rect x="0" y="0" width="820" height="1040" fill="#fdfbf4"/>
    <text x="120" y="240" font-family="Georgia, serif" font-size="56" font-weight="bold" fill="#0f766e">Informe anual</text>
    <rect x="120" y="270" width="240" height="6" fill="#fbbf24"/>
    ${lines}
    <text x="120" y="720" font-family="Georgia, serif" font-size="22" fill="#58655f">Documento de prueba para el reconocimiento optico de caracteres.</text>
    <rect x="120" y="930" width="580" height="2" fill="#d6dcd8"/>
    <text x="120" y="970" font-family="Georgia, serif" font-size="24" fill="#0f766e">AcroScanner · Lima, Peru</text>
  </g>
</svg>`;

const output = path.resolve("e2e/fixtures/documento.jpg");
await mkdir(path.dirname(output), { recursive: true });
await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toFile(output);
console.log(`Fixture: ${output}`);
