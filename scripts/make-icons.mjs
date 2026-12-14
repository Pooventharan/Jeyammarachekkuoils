// Generates the PWA icons from the brand mark (dark wood tile, gold press rings and oil drop).
import sharp from 'sharp';

const mark = (size, pad) => {
  const s = size * (1 - pad * 2), o = size * pad;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="#3d2010"/>
  <g transform="translate(${o} ${o}) scale(${s / 32})">
    <circle cx="16" cy="16" r="15" fill="#d98e1f"/>
    <circle cx="16" cy="16" r="11" fill="none" stroke="#2b1608" stroke-width="1.2"/>
    <circle cx="16" cy="16" r="7" fill="none" stroke="#2b1608" stroke-width="1.2"/>
    <path d="M16 8c3 4 4.5 6 4.5 8.5a4.5 4.5 0 0 1-9 0C11.5 14 13 12 16 8z" fill="#2b1608"/>
  </g></svg>`;
};
const out = [['icon-192.png', 192, 0.1], ['icon-512.png', 512, 0.1], ['icon-maskable-512.png', 512, 0.22], ['apple-touch-icon.png', 180, 0.1]];
for (const [name, size, pad] of out) { await sharp(Buffer.from(mark(size, pad))).png().toFile(`public/icons/${name}`); console.log(name, size); }
