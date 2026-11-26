// Bannière animée du README, dans le style du profil GitHub Nave20.
// Copier ce fichier dans tools/readme-banner.mjs du dépôt, remplir CONFIG, puis : node tools/readme-banner.mjs
// Sortie : .github/assets/banner.svg. Polices système seulement (GitHub affiche le SVG dans une <img>).
import { mkdirSync, writeFileSync } from 'node:fs';

const C = {
  canvas: '#12141a', line: '#2a2f3a', ink: '#f3f4f6', muted: '#9aa3b2', dim: '#5d6573',
  coral: '#ff5f45', amber: '#ffb21e', teal: '#14c8a8', sky: '#3d9bff',
};

// ===================== À REMPLIR POUR CHAQUE PROJET =====================
const CONFIG = {
  title: 'Campaign Console',
  titleSize: 84,
  prompt: '~/campaign $ npm run tauri dev',
  phrases: [
    'fronts that heat up on their own',
    'a map of Paris that follows the table',
    'Tauri · TypeScript · Python · MCP',
  ],
  footer: 'desktop app for game masters · interface in French',
  accent: C.coral,
  accent2: C.amber,
  decor: 'rings',
  ariaLabel: 'Campaign Console: a desktop control room for tabletop RPG game masters',
};
// ========================================================================

const SANS = `'Segoe UI', -apple-system, 'Helvetica Neue', Ubuntu, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', Menlo, monospace`;
const MW = 0.6;
const r = (n) => Math.round(n * 100) / 100;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function mono(x, y, str, size, fill, extra = '') {
  return `<text x="${x}" y="${y}" font-family="${MONO}" font-size="${size}" fill="${fill}" textLength="${r(str.length * size * MW)}" lengthAdjust="spacingAndGlyphs" xml:space="preserve" ${extra}>${esc(str)}</text>`;
}

function typingValues(n, cw, { start, type, hold, erase }, dur) {
  const kt = [0], vals = [0];
  const push = (t, v) => { kt.push(r(Math.min(t / dur, 1))); vals.push(r(v)); };
  for (let i = 1; i <= n; i++) push(start + (type * i) / n, i * cw);
  const e0 = start + type + hold, steps = Math.min(n, 12);
  for (let i = 1; i <= steps; i++) push(e0 + (erase * i) / steps, (n - Math.round((n * i) / steps)) * cw);
  if (kt[kt.length - 1] < 1) { kt.push(1); vals.push(vals[vals.length - 1]); }
  for (let i = 1; i < kt.length; i++) if (kt[i] <= kt[i - 1]) kt[i] = r(kt[i - 1] + 0.0001);
  kt[kt.length - 1] = 1;
  return { keyTimes: kt.join(';'), values: vals.join(';') };
}

let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function blocks() {
  const box = (x, y, w, d, h, col) => {
    const a = 0.5, p = (pts) => pts.map(([px, py]) => `${r(px)},${r(py)}`).join(' ');
    const top = [[x, y - h], [x + w, y - h - w * a], [x + w + d, y - h - w * a + d * a], [x + d, y - h + d * a]];
    const left = [[x, y], [x, y - h], [x + d, y - h + d * a], [x + d, y + d * a]];
    const right = [[x + d, y + d * a], [x + d, y - h + d * a], [x + w + d, y - h - w * a + d * a], [x + w + d, y - w * a + d * a]];
    return `<polygon points="${p(left)}" fill="${col}" fill-opacity=".10"/><polygon points="${p(right)}" fill="${col}" fill-opacity=".05"/><polygon points="${p(top)}" fill="${col}" fill-opacity=".22"/>`;
  };
  let out = '';
  for (let row = 0; row < 7; row++) for (let col = 0; col < 9; col++) {
    if (rnd() < 0.22) continue;
    const x = 640 + col * 62 + row * 30, y = 260 + row * 26 - col * 31;
    const tall = rnd() < 0.12, h = tall ? 70 + rnd() * 50 : 14 + rnd() * 34;
    if (x > 1230 || y - h < 30) continue;
    out += box(x, y, 22 + rnd() * 14, 14 + rnd() * 10, h, tall ? CONFIG.accent2 : CONFIG.accent);
  }
  return out;
}

function rings() {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const rad = 60 + i * 38;
    out += `<circle cx="1000" cy="160" r="${rad}" fill="none" stroke="${i % 2 ? CONFIG.accent2 : CONFIG.accent}" stroke-opacity="${0.5 - i * 0.06}" stroke-width="1.5" stroke-dasharray="${4 + i * 3} ${6 + i * 2}"><animateTransform attributeName="transform" type="rotate" from="${i % 2 ? 360 : 0} 1000 160" to="${i % 2 ? 0 : 360} 1000 160" dur="${40 + i * 12}s" repeatCount="indefinite"/></circle>`;
  }
  return out;
}

// Polyèdre en fil de fer qui tourne doucement sur lui-même (V : sommets, E : arêtes, scale : taille).
function wireframe(V, E, scale) {
  const cx = 1010, cy = 160, R = 150, frames = 24, dur = 36;
  const proj = (a) => V.map(([x, y, z]) => {
    const ca = Math.cos(a), sa = Math.sin(a), x1 = x * ca + z * sa, z1 = -x * sa + z * ca;
    const cb = Math.cos(0.35), sb = Math.sin(0.35), y2 = y * cb - z1 * sb;
    return [cx + (x1 * R) / scale, cy - (y2 * R) / scale];
  });
  let out = '';
  E.forEach(([i, j], n) => {
    const vals = { x1: [], y1: [], x2: [], y2: [] };
    for (let f = 0; f <= frames; f++) {
      const P = proj((f / frames) * Math.PI * 2 * 0.4);
      vals.x1.push(r(P[i][0])); vals.y1.push(r(P[i][1])); vals.x2.push(r(P[j][0])); vals.y2.push(r(P[j][1]));
    }
    const anim = (k) => `<animate attributeName="${k}" dur="${dur}s" repeatCount="indefinite" values="${[...vals[k], ...vals[k].slice(0, -1).reverse()].join(';')}"/>`;
    out += `<line x1="${vals.x1[0]}" y1="${vals.y1[0]}" x2="${vals.x2[0]}" y2="${vals.y2[0]}" stroke="${n % 3 ? CONFIG.accent : CONFIG.accent2}" stroke-opacity=".55" stroke-width="1.6">${anim('x1')}${anim('y1')}${anim('x2')}${anim('y2')}</line>`;
  });
  return out;
}

// Dé à 20 faces (icosaèdre) : Foundry, jeux d20.
function d20() {
  const t = (1 + Math.sqrt(5)) / 2;
  const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  const E = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
    if (Math.abs(Math.hypot(...V[i].map((v, k) => v - V[j][k])) - 2) < 1e-6) E.push([i, j]);
  }
  return wireframe(V, E, 1.9);
}

// Dé à 10 faces (trapézoèdre pentagonal) : Monde des Ténèbres.
function d10() {
  const h = 0.12, V = [[0, 1.15, 0], [0, -1.15, 0]];
  for (let k = 0; k < 5; k++) V.push([Math.cos((k * 2 * Math.PI) / 5), h, Math.sin((k * 2 * Math.PI) / 5)]);
  for (let k = 0; k < 5; k++) V.push([Math.cos(((k + 0.5) * 2 * Math.PI) / 5), -h, Math.sin(((k + 0.5) * 2 * Math.PI) / 5)]);
  const E = [];
  for (let k = 0; k < 5; k++) {
    const up = 2 + k, lo = 7 + k, upNext = 2 + ((k + 1) % 5);
    E.push([0, up], [up, lo], [lo, upNext], [lo, 1]);
  }
  return wireframe(V, E, 1.35);
}

function banner() {
  const W = 1200, H = 320, dur = 13.5, size = 22, cw = size * MW, x0 = 72, y0 = 240;
  let typed = '', clips = '';
  CONFIG.phrases.forEach((p, i) => {
    const v = typingValues(p.length, cw, { start: i * 4.5 + 0.2, type: 1.6, hold: 2, erase: 0.5 }, dur);
    clips += `<clipPath id="tp${i}"><rect x="${x0}" y="${y0 - 26}" height="36" width="0"><animate attributeName="width" dur="${dur}s" repeatCount="indefinite" calcMode="discrete" keyTimes="${v.keyTimes}" values="${v.values}"/></rect></clipPath>`;
    typed += `<g clip-path="url(#tp${i})">${mono(x0, y0, p, size, C.ink)}</g>`;
    typed += `<rect y="${y0 - 19}" width="11" height="24" fill="${C.amber}" x="${x0}"><animate attributeName="x" dur="${dur}s" repeatCount="indefinite" calcMode="discrete" keyTimes="${v.keyTimes}" values="${v.values.split(';').map((w) => r(x0 + +w + 3)).join(';')}"/>`
      + `<animate attributeName="opacity" dur="${dur}s" repeatCount="indefinite" calcMode="discrete" keyTimes="0;${r((i * 4.5) / dur) || 0.0001};${r(((i + 1) * 4.5) / dur)};1" values="0;1;0;0"/></rect>`;
  });
  const glow = (cx, cy, rad, col, path, d) =>
    `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${col}" opacity=".6"><animateTransform attributeName="transform" type="translate" dur="${d}s" repeatCount="indefinite" values="${path}" calcMode="spline" keySplines="${Array(path.split(';').length - 1).fill('.45 0 .55 1').join(';')}"/></circle>`;
  const decor = { blocks, rings, d20, d10 }[CONFIG.decor]?.() ?? '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(CONFIG.ariaLabel)}">
<defs>
  <clipPath id="frame"><rect width="${W}" height="${H}" rx="18"/></clipPath>
  <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="60"/></filter>
  <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.1" fill="#ffffff" opacity=".07"/></pattern>
  <linearGradient id="fade" x1="0" x2="1"><stop offset="0" stop-color="${C.canvas}"/><stop offset=".5" stop-color="${C.canvas}" stop-opacity=".88"/><stop offset="1" stop-color="${C.canvas}" stop-opacity="0"/></linearGradient>
  <linearGradient id="name" x1="0" x2="1"><stop offset="0" stop-color="${CONFIG.accent}"/><stop offset="1" stop-color="${CONFIG.accent2}"/></linearGradient>
  ${clips}
</defs>
<g clip-path="url(#frame)">
  <rect width="${W}" height="${H}" fill="${C.canvas}"/>
  <g filter="url(#soft)">
    ${glow(900, 150, 170, CONFIG.accent, '0 0;-50 30;30 50;0 0', 18)}
    ${glow(1100, 260, 120, CONFIG.accent2, '0 0;40 -40;-30 -10;0 0', 21)}
  </g>
  <g>${decor}</g>
  <rect width="${W}" height="${H}" fill="url(#dots)"/>
  <rect width="${W * 0.72}" height="${H}" fill="url(#fade)"/>
  ${mono(x0, 80, CONFIG.prompt, 18, C.muted)}
  <text x="${x0 - 4}" y="186" font-family="${SANS}" font-size="${CONFIG.titleSize}" font-weight="800" letter-spacing="-4" fill="url(#name)">${esc(CONFIG.title)}</text>
  ${mono(x0, y0, '>', size, C.teal, `transform="translate(-26 0)"`)}
  ${typed}
  ${mono(x0, 288, CONFIG.footer, 15, C.dim)}
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="18" fill="none" stroke="${C.line}"/>
</g>
</svg>`;
}

mkdirSync('.github/assets', { recursive: true });
writeFileSync('.github/assets/banner.svg', banner());
console.log('.github/assets/banner.svg');
