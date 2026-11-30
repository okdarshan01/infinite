import { writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import {
  thresholdPath,
  thresholdStroke,
  thresholdViewBox,
} from '../src/shared/brand.ts';

function iconSvg(
  size: number,
  fullBleed: boolean,
  inset: number,
  adaptive = false,
) {
  const styles = adaptive
    ? `<style>
    @media (prefers-color-scheme: dark) {
      .tile { fill: #151922; }
      .mark { stroke: #a9cdbc; }
    }
  </style>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  ${styles}
  <rect class="tile" width="64" height="64" rx="${fullBleed ? 0 : 14}" fill="#f8f5ee"/>
  <svg x="${inset}" y="${inset}" width="${64 - inset * 2}" height="${64 - inset * 2}" viewBox="${thresholdViewBox}">
    <path class="mark" d="${thresholdPath}" fill="none" stroke="#315a50" stroke-width="${thresholdStroke}" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
</svg>
`;
}

const publicFile = (name: string) =>
  new URL('../public/' + name, import.meta.url);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { name, size, fullBleed, inset } of [
    { name: 'icon-192.png', size: 192, fullBleed: false, inset: 3 },
    { name: 'icon-512.png', size: 512, fullBleed: false, inset: 3 },
    { name: 'icon-maskable.png', size: 512, fullBleed: true, inset: 9 },
    { name: 'apple-touch-icon.png', size: 180, fullBleed: true, inset: 5 },
  ]) {
    const svg = iconSvg(size, fullBleed, inset);
    const png = await page.evaluate(
      async ({ svg, size }) => {
        const image = new Image();
        image.src =
          'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('The icon canvas is unavailable.');
        context.drawImage(image, 0, 0);
        return canvas.toDataURL('image/png').split(',')[1];
      },
      { svg, size },
    );
    await writeFile(publicFile(name), Buffer.from(png, 'base64'));
  }
  await writeFile(publicFile('liminal.svg'), iconSvg(64, false, 3, true));
} finally {
  await browser.close();
}
