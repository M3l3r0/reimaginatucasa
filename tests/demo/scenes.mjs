// Ilustraciones vectoriales de estancias (antes / nórdico / japandi) para el vídeo demo.
// Son dibujos, no fotos: sirven para enseñar el flujo de la extensión sin gastar en la API.

const W = 1200;
const H = 900;
const VP = { x: 600, y: 400 };
const BW = { l: 270, r: 930, t: 170, b: 610 }; // pared del fondo

const P = {
  before: { wall: '#cbc19d', back: '#c4b993', side: '#bdb28c', ceil: '#ddd6bf', floor: '#a4664a', floorLine: '#7d4a33', tiles: true, light: 0.0, dim: 0.16 },
  nordico: { wall: '#f1ede6', back: '#ebe5da', side: '#e4ddd1', ceil: '#f7f4ef', floor: '#d8b98d', floorLine: '#c29f72', tiles: false, light: 0.35, dim: 0 },
  japandi: { wall: '#e4d8c5', back: '#d6c5aa', side: '#ddd0bb', ceil: '#efe7da', floor: '#8c6547', floorLine: '#6f4d34', tiles: false, light: 0.28, dim: 0 },
};

const r = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const e = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
const poly = (pts, fill, extra = '') => `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="${fill}" ${extra}/>`;
const line = (x1, y1, x2, y2, stroke, w = 2, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
const shadow = (cx, cy, rx, ry, o = 0.22) => e(cx, cy, rx, ry, `rgba(40,25,10,${o})`, 'filter="url(#blur)"');

function shell(p) {
  const floorY = (x0) => VP.x + (x0 - VP.x) * ((H - VP.y) / (BW.b - VP.y));
  let floorLines = '';
  for (let x0 = BW.l - 600; x0 <= BW.r + 600; x0 += p.tiles ? 66 : 44) {
    floorLines += line(x0, BW.b, floorY(x0), H, p.floorLine, p.tiles ? 2 : 1.4, 'opacity=".55"');
  }
  if (p.tiles) {
    let y = BW.b;
    let step = 22;
    while (y < H) {
      y += step;
      step *= 1.32;
      floorLines += line(0, y, W, y, p.floorLine, 2, 'opacity=".55"');
    }
  } else {
    // juntas de tablas escalonadas
    for (let i = 0; i < 40; i++) {
      const t = (i * 37) % 100 / 100;
      const y = BW.b + (H - BW.b) * (0.08 + 0.9 * t * t);
      const x = 120 + ((i * 263) % 960);
      floorLines += line(x, y, x + 6 + 40 * t, y, p.floorLine, 1.2, 'opacity=".5"');
    }
  }
  return `
  ${poly([[0, 0], [W, 0], [BW.r, BW.t], [BW.l, BW.t]], p.ceil)}
  ${poly([[0, 0], [BW.l, BW.t], [BW.l, BW.b], [0, H]], p.side)}
  ${poly([[W, 0], [BW.r, BW.t], [BW.r, BW.b], [W, H]], p.wall)}
  ${r(BW.l, BW.t, BW.r - BW.l, BW.b - BW.t, p.back)}
  <g clip-path="url(#floorClip)">${poly([[0, H], [W, H], [BW.r, BW.b], [BW.l, BW.b]], p.floor)}${floorLines}</g>
  ${r(BW.l, BW.b - 12, BW.r - BW.l, 12, 'rgba(255,255,255,.35)')}
  ${poly([[0, H], [BW.l, BW.b], [BW.l, BW.b - 12], [0, H - 30]], 'rgba(255,255,255,.25)')}
  ${poly([[W, H], [BW.r, BW.b], [BW.r, BW.b - 12], [W, H - 30]], 'rgba(255,255,255,.25)')}`;
}

function windowBack(x, y, w, h, curtains) {
  return `
  ${r(x - 10, y - 10, w + 20, h + 20, '#f7f5f0', 4)}
  <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#sky)"/>
  ${r(x, y + h * 0.62, w * 0.35, h * 0.38, '#b9c7cf')}${r(x + w * 0.3, y + h * 0.5, w * 0.22, h * 0.5, '#a9b9c3')}
  ${r(x + w * 0.58, y + h * 0.66, w * 0.42, h * 0.34, '#c3cfd5')}
  ${e(x + w * 0.82, y + h * 0.6, 34, 40, '#8fae8a')}${e(x + w * 0.72, y + h * 0.68, 28, 30, '#9cb895')}
  ${line(x + w / 2, y, x + w / 2, y + h, '#f7f5f0', 8)}${line(x, y + h * 0.42, x + w, y + h * 0.42, '#f7f5f0', 7)}
  ${r(x - 18, y + h + 8, w + 36, 10, '#efece6', 2)}
  ${curtains ? `${r(x - 60, y - 30, 58, h + 60, curtains, 6, 'opacity=".92"')}${r(x + w + 2, y - 30, 58, h + 60, curtains, 6, 'opacity=".92"')}
    ${line(x - 70, y - 32, x + w + 70, y - 32, '#6b5a48', 4)}` : ''}`;
}

function lightRays(p, x, w) {
  if (!p.light) return '';
  return `<polygon points="${x},${BW.t + 70} ${x + w},${BW.t + 70} ${x + w + 260},${H} ${x - 120},${H}" fill="url(#rays)" opacity="${p.light}"/>`;
}

const plant = (x, baseY, s = 1, pot = '#e9e4dc') => `
  ${shadow(x, baseY + 4, 46 * s, 10 * s)}
  <path d="M${x - 26 * s},${baseY - 70 * s} L${x + 26 * s},${baseY - 70 * s} L${x + 20 * s},${baseY} L${x - 20 * s},${baseY} Z" fill="${pot}"/>
  ${line(x, baseY - 70 * s, x - 6 * s, baseY - 230 * s, '#5d6b45', 4 * s)}${line(x, baseY - 70 * s, x + 18 * s, baseY - 200 * s, '#5d6b45', 4 * s)}
  ${[[-40, -230], [-10, -270], [30, -240], [-55, -180], [45, -190], [5, -205], [-25, -140], [35, -140]]
    .map(([dx, dy], i) => e(x + dx * s, baseY + dy * s, 30 * s, 20 * s, i % 2 ? '#5f8a55' : '#4f7a48', `transform="rotate(${(i * 37) % 60 - 30} ${x + dx * s} ${baseY + dy * s})"`))
    .join('')}`;

const art = (x, y, w, h, colors, frame = '#2e2a26') => `
  ${r(x - 6, y - 6, w + 12, h + 12, frame, 2)}${r(x, y, w, h, '#f6f2ea')}
  ${e(x + w * 0.38, y + h * 0.55, w * 0.26, h * 0.26, colors[0])}${r(x + w * 0.45, y + h * 0.2, w * 0.35, h * 0.5, colors[1], 3, 'opacity=".85"')}`;

const pendant = (x, y, color = '#fff', len = 120) => `${line(x, 0, x, y - 10, '#555', 2)}<path d="M${x - 50},${y + 30} Q${x},${y - 50} ${x + 50},${y + 30} Z" fill="${color}"/>${e(x, y + 32, 18, 6, '#fff7d6')}`;
const lantern = (x, y, rad = 46) => `${line(x, 0, x, y - rad, '#6b5a48', 2)}${e(x, y, rad, rad * 1.1, '#f7efdf')}
  ${[-0.6, -0.2, 0.2, 0.6].map((k) => `<ellipse cx="${x}" cy="${y + k * rad}" rx="${rad * Math.sqrt(1 - k * k)}" ry="4" fill="none" stroke="#d8c8ac" stroke-width="2"/>`).join('')}`;

function sofa(x, y, w, color, cushions = [], low = false) {
  const h = low ? 95 : 130;
  const arm = 34;
  return `${shadow(x + w / 2, y + 8, w / 2 + 30, 16)}
  ${r(x, y - h, w, h * 0.62, color, 18)}
  ${r(x - 6, y - h * 0.55, w + 12, h * 0.4, shade(color, -8), 12)}
  ${r(x - arm / 2, y - h * 0.72, arm, h * 0.72, shade(color, -14), 14)}${r(x + w - arm / 2, y - h * 0.72, arm, h * 0.72, shade(color, -14), 14)}
  ${r(x - 4, y - h * 0.2, w + 8, h * 0.2, shade(color, -22), 6)}
  ${cushions.map((c, i) => r(x + 30 + i * ((w - 120) / Math.max(1, cushions.length - 1 || 1)), y - h * 0.95, 64, 56, c, 14, `transform="rotate(${i % 2 ? 6 : -6} ${x + 60 + i * 80} ${y - h * 0.7})"`)).join('')}
  ${low ? '' : `${r(x + 14, y - 4, 8, 14, '#3a2f26')}${r(x + w - 22, y - 4, 8, 14, '#3a2f26')}`}`;
}

function shade(hex, pct) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + (pct / 100) * 255)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

const rugPersp = (cx, y1, y2, w1, w2, fill, border) =>
  poly([[cx - w1, y1], [cx + w1, y1], [cx + w2, y2], [cx - w2, y2]], fill, border ? `stroke="${border}" stroke-width="6"` : '');

// ---------------------------------------------------------------------------------
const ROOMS = {
  salon: {
    before: (p) => `
      ${windowBack(600, 240, 240, 250, null)}
      ${r(615, 520, 210, 60, '#e2ddd0', 4)}${[0, 1, 2, 3, 4, 5, 6].map((i) => line(625 + i * 30, 524, 625 + i * 30, 576, '#c9c3b5', 4)).join('')}
      ${line(470, 0, 470, 210, '#333', 2)}${e(470, 222, 12, 16, '#fff6c8')}
      ${sofa(300, 690, 250, '#6e4b33', [], false)}
      ${r(330, 586, 40, 4, '#5b3c27')}
      ${shadow(860, 700, 70, 12)}${r(800, 600, 120, 100, '#b58a5a', 2)}${line(800, 640, 920, 640, '#8d6a43', 3)}${r(810, 555, 90, 50, '#a47a4c', 2)}${line(810, 575, 900, 575, '#8d6a43', 2)}
      ${r(330, 230, 70, 90, '#b8ad8a', 2, 'opacity=".5"')}
      ${e(380, 300, 60, 40, 'rgba(120,100,60,.12)')}${e(820, 220, 80, 30, 'rgba(120,100,60,.10)')}
      ${shadow(560, 820, 90, 14)}${r(500, 760, 120, 60, '#c9a46e', 2)}${line(500, 790, 620, 790, '#a3804f', 3)}`,
    nordico: (p) => `
      ${windowBack(600, 240, 240, 250, '#f6f3ee')}
      ${lightRays(p, 600, 240)}
      ${rugPersp(560, 640, 860, 300, 470, '#e6e3de', '#d6d2cb')}
      ${art(330, 250, 110, 140, ['#d9a35b', '#8ea79a'])}${art(460, 280, 90, 110, ['#c7765a', '#e8ddc9'])}
      ${sofa(300, 640, 270, '#cfd1cf', ['#d9a35b', '#9fb3a2', '#ece8e0'])}
      ${pendant(560, 230, '#ffffff')}
      <path d="M200,700 Q190,380 300,380" fill="none" stroke="#2f2f2f" stroke-width="6"/>${e(300, 392, 36, 20, '#2f2f2f')}${r(176, 696, 50, 10, '#2f2f2f', 4)}
      ${shadow(560, 790, 130, 18)}${e(560, 730, 120, 34, '#c9a271')}${e(560, 724, 120, 34, '#d9b483')}${r(500, 734, 8, 60, '#b08a5a')}${r(612, 734, 8, 60, '#b08a5a')}
      ${r(520, 696, 46, 28, '#f2efe9', 6)}${e(612, 708, 22, 14, '#5f8a55')}
      ${plant(900, 700, 1.25)}
      ${r(700, 560, 120, 60, '#e9e4dc', 6)}${r(718, 540, 30, 24, '#c9a271', 3)}`,
    japandi: (p) => `
      ${windowBack(600, 240, 240, 250, '#efe6d6')}
      ${lightRays(p, 600, 240)}
      ${rugPersp(560, 640, 870, 320, 500, '#cdbb9c', '#bba784')}
      ${r(300, 300, 240, 10, '#5a4030', 2)}${r(320, 262, 30, 38, '#efe8dc', 10)}${e(395, 285, 22, 16, '#2f2a25')}${r(450, 270, 18, 30, '#a68a64', 6)}
      ${e(430, 470, 42, 42, 'none', 'stroke="#3a3530" stroke-width="7" stroke-dasharray="210 60"')}
      ${sofa(290, 650, 300, '#cdbfa8', ['#a68a64', '#efe8dc'], true)}
      ${lantern(560, 220, 52)}
      ${shadow(560, 790, 160, 16)}${r(420, 730, 280, 30, '#3d2e23', 4)}${r(430, 760, 12, 40, '#2e221a')}${r(678, 760, 12, 40, '#2e221a')}
      ${e(470, 722, 26, 14, '#efe8dc')}${r(600, 700, 22, 30, '#2f2a25', 8)}${line(611, 700, 600, 650, '#4b3a2c', 3)}${line(611, 700, 630, 645, '#4b3a2c', 3)}
      ${r(860, 560, 46, 150, '#e9e2d6', 20)}${line(883, 560, 860, 360, '#4b3a2c', 4)}${line(883, 560, 920, 380, '#4b3a2c', 4)}${line(875, 470, 845, 430, '#4b3a2c', 3)}
      ${e(870, 362, 16, 10, '#6f7d4f')}${e(918, 380, 14, 9, '#6f7d4f')}${e(846, 428, 12, 8, '#6f7d4f')}`,
  },
  dormitorio: {
    before: (p) => `
      ${windowBack(330, 240, 200, 230, null)}
      ${line(600, 0, 600, 220, '#333', 2)}${e(600, 232, 12, 16, '#fff6c8')}
      ${shadow(600, 760, 260, 20)}${r(380, 690, 420, 70, '#e6e0d2', 10)}<path d="M400,690 Q520,650 640,690 T790,690" fill="#d8d0bf"/>${r(400, 670, 110, 30, '#ece7dc', 12)}
      ${r(700, 330, 190, 280, '#7a5638', 3)}${line(795, 340, 795, 600, '#5c4029', 3)}${e(785, 470, 4, 4, '#c9a46e')}${e(805, 470, 4, 4, '#c9a46e')}
      ${shadow(320, 820, 80, 12)}${r(260, 760, 120, 60, '#c9a46e', 2)}${r(280, 715, 90, 50, '#b58a5a', 2)}
      ${e(560, 300, 90, 40, 'rgba(120,100,60,.12)')}`,
    nordico: (p) => `
      ${windowBack(330, 240, 200, 230, '#f6f3ee')}
      ${lightRays(p, 330, 200)}
      ${rugPersp(640, 690, 880, 300, 450, '#e9e5de', '#dcd7cf')}
      ${art(600, 250, 180, 120, ['#9fb3a2', '#d9a35b'])}
      ${r(540, 400, 300, 170, '#d4b48a', 14)}
      ${shadow(690, 768, 230, 16)}${r(530, 750, 10, 22, '#b08a5a')}${r(840, 750, 10, 22, '#b08a5a')}${r(520, 560, 340, 200, '#f4f2ee', 22)}${r(520, 640, 340, 120, '#e9e6e0', 18)}${r(520, 690, 340, 50, '#d9a35b', 10)}
      ${r(560, 520, 110, 60, '#ffffff', 20)}${r(700, 520, 110, 60, '#ffffff', 20)}${r(620, 545, 90, 50, '#9fb3a2', 16)}
      ${r(430, 560, 80, 80, '#d4b48a', 6)}${r(870, 560, 80, 80, '#d4b48a', 6)}
      ${r(455, 500, 30, 60, '#2f2f2f', 2)}${poly([[440, 500], [500, 500], [490, 470], [450, 470]], '#f2efe9')}
      ${r(895, 500, 30, 60, '#2f2f2f', 2)}${poly([[880, 500], [940, 500], [930, 470], [890, 470]], '#f2efe9')}
      ${plant(300, 760, 1.1)}`,
    japandi: (p) => `
      ${windowBack(330, 240, 200, 230, '#efe6d6')}
      ${lightRays(p, 330, 200)}
      ${rugPersp(650, 700, 890, 330, 480, '#cdbb9c', null)}
      ${e(690, 330, 70, 70, 'none', 'stroke="#2f2a25" stroke-width="9" stroke-dasharray="380 60"')}
      ${shadow(690, 800, 270, 20)}${r(470, 740, 440, 40, '#3d2e23', 6)}${r(490, 640, 400, 110, '#e8dfcf', 18)}${r(490, 700, 400, 50, '#a68a64', 12)}
      ${r(520, 600, 120, 54, '#f3ede2', 18)}${r(660, 600, 120, 54, '#f3ede2', 18)}
      ${r(480, 470, 420, 140, '#4a3628', 10)}
      ${e(420, 740, 34, 38, '#f7efdf')}${e(960, 740, 34, 38, '#f7efdf')}
      ${r(870, 610, 70, 26, '#3d2e23', 4)}${r(892, 585, 26, 26, '#2f2a25', 8)}${e(905, 560, 34, 18, '#5f7348')}
      ${r(300, 640, 30, 160, '#e9e2d6', 14)}${line(315, 640, 300, 470, '#4b3a2c', 3)}${line(315, 640, 345, 500, '#4b3a2c', 3)}`,
  },
  comedor: {
    before: (p) => `
      ${windowBack(560, 240, 260, 240, null)}
      ${r(430, 150, 240, 14, '#f4f4f0', 6)}${r(440, 164, 220, 6, '#ddd', 3)}
      ${shadow(520, 770, 200, 20)}${r(360, 660, 320, 22, '#9a7a55', 3)}${r(370, 682, 10, 90, '#7c5f40')}${r(660, 682, 10, 90, '#7c5f40')}
      ${[300, 690].map((x) => `${r(x, 640, 60, 70, '#e9e6df', 8)}${r(x + 6, 710, 48, 12, '#e3dfd6', 4)}${r(x + 8, 722, 6, 60, '#cfcac0')}${r(x + 46, 722, 6, 60, '#cfcac0')}`).join('')}
      ${r(820, 560, 100, 60, '#b58a5a', 2)}${r(800, 610, 130, 90, '#c9a46e', 2)}
      ${e(400, 320, 90, 40, 'rgba(120,100,60,.12)')}`,
    nordico: (p) => `
      ${windowBack(560, 240, 260, 240, '#f6f3ee')}
      ${lightRays(p, 560, 260)}
      ${r(300, 470, 220, 130, '#d4b48a', 6)}${line(373, 480, 373, 590, '#bf9d70', 3)}${line(446, 480, 446, 590, '#bf9d70', 3)}
      ${r(320, 420, 40, 50, '#f2efe9', 10)}${e(480, 440, 26, 30, '#5f8a55')}${r(470, 455, 20, 15, '#e9e4dc')}
      ${art(330, 260, 150, 110, ['#c7765a', '#9fb3a2'])}
      ${pendant(480, 250, '#2f2f2f')}${pendant(600, 280, '#ffffff')}
      ${shadow(560, 790, 230, 22)}${e(560, 700, 210, 52, '#c9a271')}${e(560, 694, 210, 52, '#d9b483')}${r(552, 744, 16, 60, '#b08a5a')}${e(560, 806, 70, 12, '#b08a5a')}
      ${e(560, 680, 40, 12, '#f2efe9')}${e(520, 672, 18, 10, '#5f8a55')}
      ${[[330, '#efebe4'], [740, '#efebe4'], [430, '#d9a35b'], [640, '#9fb3a2']].map(([x, c]) => `${r(x, 690, 90, 20, c, 8)}${r(x + 10, 610, 70, 84, 'none', 30, `stroke="#c29f72" stroke-width="6"`)}${r(x + 10, 710, 6, 80, '#c29f72')}${r(x + 74, 710, 6, 80, '#c29f72')}`).join('')}
      ${plant(910, 720, 1.2)}`,
    japandi: (p) => `
      ${windowBack(560, 240, 260, 240, '#efe6d6')}
      ${lightRays(p, 560, 260)}
      ${r(300, 520, 230, 80, '#3d2e23', 4)}${r(320, 470, 34, 50, '#efe8dc', 12)}${e(420, 500, 30, 20, '#2f2a25')}${r(470, 480, 16, 40, '#a68a64', 6)}
      ${e(400, 330, 60, 60, 'none', 'stroke="#2f2a25" stroke-width="7" stroke-dasharray="320 60"')}
      ${lantern(560, 250, 60)}
      ${shadow(560, 800, 270, 20)}${r(320, 690, 480, 30, '#3d2e23', 4)}${r(340, 720, 14, 80, '#2e221a')}${r(766, 720, 14, 80, '#2e221a')}
      ${r(360, 800, 400, 22, '#5a4030', 4)}
      ${r(480, 665, 40, 26, '#efe8dc', 8)}${r(600, 650, 22, 40, '#2f2a25', 8)}${line(611, 650, 595, 590, '#4b3a2c', 3)}${line(611, 650, 640, 600, '#4b3a2c', 3)}
      ${[330, 790].map((x) => `${r(x - 30, 640, 60, 60, '#cdbfa8', 10)}${r(x - 26, 700, 6, 70, '#3d2e23')}${r(x + 20, 700, 6, 70, '#3d2e23')}`).join('')}
      ${r(880, 560, 50, 150, '#e9e2d6', 20)}${line(905, 560, 880, 380, '#4b3a2c', 4)}${line(905, 560, 950, 400, '#4b3a2c', 4)}`,
  },
};

export const ROOM_IDS = Object.keys(ROOMS);

export function roomSVG(room, variant) {
  const p = P[variant];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fc6e6"/><stop offset="1" stop-color="#e3eef5"/></linearGradient>
    <linearGradient id="rays" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff8e6" stop-opacity=".9"/><stop offset="1" stop-color="#fff8e6" stop-opacity="0"/></linearGradient>
    <radialGradient id="vignette" cx=".5" cy=".5" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient>
    <filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
    <clipPath id="floorClip"><polygon points="0,${H} ${W},${H} ${BW.r},${BW.b} ${BW.l},${BW.b}"/></clipPath>
  </defs>
  ${shell(p)}
  ${ROOMS[room][variant](p)}
  ${p.dim ? `<rect width="${W}" height="${H}" fill="rgb(60,45,25)" opacity="${p.dim}"/>` : ''}
  <rect width="${W}" height="${H}" fill="url(#vignette)"/>
  </svg>`;
}
