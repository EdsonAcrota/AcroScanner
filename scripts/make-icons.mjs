import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const glyph = `
  <path d="M14 19v-4h4M34 19v-4h-4M14 29v4h4M34 29v4h-4"
        fill="none" stroke="#d9efe9" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M19 31l5-13 5 13M21 26.5h6"
        fill="none" stroke="#fbbf24" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
`;

const normal = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <rect width="48" height="48" rx="13" fill="#0f766e"/>
  ${glyph}
</svg>`;

const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <rect width="48" height="48" fill="#0f766e"/>
  <g transform="translate(24 24) scale(0.76) translate(-24 -24)">${glyph}</g>
</svg>`;

await mkdir("public/icons", { recursive: true });

for (const size of [192, 512]) {
  await sharp(Buffer.from(normal)).resize(size, size).png().toFile(`public/icons/icon-${size}.png`);
  await sharp(Buffer.from(maskable))
    .resize(size, size)
    .png()
    .toFile(`public/icons/maskable-${size}.png`);
}

console.log("Iconos generados en public/icons");
