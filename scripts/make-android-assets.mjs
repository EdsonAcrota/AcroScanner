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

const splash = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732">
  <rect width="2732" height="2732" fill="#f3f5f0"/>
  <g transform="translate(966 966) scale(16.67)">
    <rect width="48" height="48" rx="13" fill="#0f766e"/>
    ${glyph}
  </g>
</svg>`;

await mkdir("assets", { recursive: true });
await sharp(Buffer.from(normal)).resize(1024, 1024).png().toFile("assets/icon-only.png");
await sharp(Buffer.from(splash)).png().toFile("assets/splash.png");
console.log("assets nativos listos");
