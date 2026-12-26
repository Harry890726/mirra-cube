import { GLYPHS } from './glyphs.js';

// 牌面畫在 100×125 的格子裡。刻意只挑長相差很多的牌，避免七條/八條這類難分辨的組合。
const RED = '#c4231c';
const GREEN = '#0b7a43';
const BLUE = '#1c4b9c';
const INK = '#1d1d22';

const char = (ch, color, x, y, size) =>
  `<path d="${GLYPHS[ch]}" fill="${color}" stroke="${color}" stroke-width="1.6" transform="translate(${x} ${y}) scale(${size / 100})"/>`;
const honor = (ch, color) => char(ch, color, 50, 62, 92);
const wan = (n) => char(n, INK, 50, 34, 56) + char('萬', RED, 50, 87, 60);

const dot = (x, y, r, color) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/><circle cx="${x}" cy="${y}" r="${r * 0.62}" fill="none" stroke="#fffdf4" stroke-width="${r * 0.17}"/><circle cx="${x}" cy="${y}" r="${r * 0.2}" fill="#fffdf4"/>`;
const bigDot =
  `<circle cx="50" cy="62" r="37" fill="${GREEN}"/><circle cx="50" cy="62" r="29" fill="#fffdf4"/>` +
  Array.from({ length: 8 }, (_, i) => `<ellipse cx="50" cy="42" rx="5.5" ry="9" fill="${RED}" transform="rotate(${i * 45} 50 62)"/>`).join('') +
  `<circle cx="50" cy="62" r="8" fill="${BLUE}"/>`;

const stick = (x, y, color, h = 44) =>
  `<g fill="${color}"><rect x="${x - 6}" y="${y - h / 2}" width="12" height="${h}" rx="5"/><rect x="${x - 9}" y="${y - h / 2}" width="18" height="7" rx="3.5"/><rect x="${x - 9}" y="${y - 3.5}" width="18" height="7" rx="3.5"/><rect x="${x - 9}" y="${y + h / 2 - 7}" width="18" height="7" rx="3.5"/></g>`;

const board =
  `<rect x="20" y="24" width="60" height="77" rx="4" fill="none" stroke="${BLUE}" stroke-width="7"/><rect x="30" y="34" width="40" height="57" rx="2" fill="none" stroke="${BLUE}" stroke-width="2.5"/>`;

export const FACES = [
  { name: '紅中', art: honor('中', RED) },
  { name: '青發', art: honor('發', GREEN) },
  { name: '一筒', art: bigDot },
  { name: '五萬', art: wan('五') },
  { name: '二條', art: stick(50, 36, GREEN, 46) + stick(50, 89, GREEN, 46) },
  { name: '東風', art: honor('東', INK) },
  { name: '白板', art: board },
  { name: '五筒', art: dot(27, 34, 15, BLUE) + dot(73, 34, 15, BLUE) + dot(50, 62, 15, RED) + dot(27, 90, 15, BLUE) + dot(73, 90, 15, BLUE) },
  { name: '北風', art: honor('北', INK) },
  { name: '一萬', art: wan('一') },
  { name: '五條', art: stick(24, 36, GREEN) + stick(76, 36, GREEN) + stick(50, 62, RED) + stick(24, 88, GREEN) + stick(76, 88, GREEN) },
  { name: '三筒', art: dot(24, 32, 16, BLUE) + dot(50, 62, 16, RED) + dot(76, 92, 16, GREEN) },
  { name: '南風', art: honor('南', INK) },
  { name: '九萬', art: wan('九') },
  { name: '西風', art: honor('西', INK) },
  { name: '二筒', art: dot(50, 34, 21, GREEN) + dot(50, 90, 21, BLUE) },
];

export const faceSVG = (kind) => `<svg viewBox="0 0 100 125" aria-hidden="true">${FACES[kind].art}</svg>`;
