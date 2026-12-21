#!/usr/bin/env node
// =====================================================================
// Sistema IMPULSO · Trama Scout CONTINUA (seamless) para el fondo
//
// Problema del mosaico original (src/assets/bg/bg-trama-scout.webp, 390×342 css px):
// los motivos se amontonan en la franja superior y en los bordes, dejando un gran
// hueco vacío; al repetirse en cuadrícula aparecen bandas sin trama y motivos
// duplicados pegados en las uniones (costuras verticales/horizontales).
//
// Este script recorta los motivos oficiales del mosaico original (componentes
// conexos del canal alfa, descartando los cortados por el borde) y los reparte
// en un mosaico nuevo con una cuadrícula con desplazamiento aleatorio y
// envoltura toroidal (un motivo que cruza el borde se dibuja también del lado
// opuesto) → la repetición no tiene costuras. La opacidad se reduce para bajar
// el ruido detrás de textos y logos.
//
// Uso (sharp NO es dependencia del proyecto):
//   npm install --no-save sharp
//   node scripts/build-seamless-pattern.mjs
// Salida: src/assets/bg/bg-trama-scout-seamless.webp (TILE px, se pinta a TILE/2 css px).
// =====================================================================
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.error('Falta sharp. Ejecuta: npm install --no-save sharp');
  process.exit(1);
}

const BG = resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets/bg');
const SRC = resolve(BG, 'bg-trama-scout.webp');
const OUT = resolve(BG, 'bg-trama-scout-seamless.webp');

const TILE = 1200; // px del mosaico (2× → 600 css px)
const CELLS = 5; // cuadrícula 5×5 → 25 motivos por mosaico, sin zonas vacías
const ALPHA = 0.62; // factor sobre la opacidad original (trama más tenue)
const SEED = 20261221;

let s = SEED >>> 0;
const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);

// ---------- 1. Recortar motivos del mosaico original ----------
const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const solid = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) solid[i] = data[i * 4 + 3] > 8 ? 1 : 0;

// Dilatación (radio 6) para agrupar trazos de un mismo motivo (p. ej. las 3 líneas de "LL").
const R = 6;
const grown = new Uint8Array(W * H);
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    if (!solid[y * W + x]) continue;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const yy = y + dy, xx = x + dx;
        if (yy >= 0 && yy < H && xx >= 0 && xx < W) grown[yy * W + xx] = 1;
      }
  }

const label = new Int32Array(W * H).fill(-1);
const boxes = [];
for (let i = 0; i < W * H; i++) {
  if (!grown[i] || label[i] >= 0) continue;
  const box = { x0: W, y0: H, x1: 0, y1: 0, n: 0 };
  const stack = [i];
  label[i] = boxes.length;
  while (stack.length) {
    const p = stack.pop();
    const x = p % W, y = (p / W) | 0;
    if (solid[p]) {
      box.x0 = Math.min(box.x0, x); box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x); box.y1 = Math.max(box.y1, y); box.n++;
    }
    for (const q of [p - 1, p + 1, p - W, p + W]) {
      if (q < 0 || q >= W * H || !grown[q] || label[q] >= 0) continue;
      if ((q === p - 1 && x === 0) || (q === p + 1 && x === W - 1)) continue;
      label[q] = boxes.length;
      stack.push(q);
    }
  }
  boxes.push(box);
}

const PAD = 2;
const sprites = [];
for (const b of boxes) {
  if (b.n < 80) continue; // ruido
  if (b.x0 <= 1 || b.y0 <= 1 || b.x1 >= W - 2 || b.y1 >= H - 2) continue; // cortado por el borde
  const left = Math.max(0, b.x0 - PAD), top = Math.max(0, b.y0 - PAD);
  const w = Math.min(W - left, b.x1 - b.x0 + 1 + PAD * 2), h = Math.min(H - top, b.y1 - b.y0 + 1 + PAD * 2);
  const raw = await sharp(SRC).ensureAlpha().extract({ left, top, width: w, height: h }).raw().toBuffer();
  for (let i = 3; i < raw.length; i += 4) raw[i] = Math.round(raw[i] * ALPHA);
  sprites.push({ w, h, raw });
}
if (sprites.length < 6) throw new Error(`Solo se encontraron ${sprites.length} motivos completos`);
console.log(`motivos recortados: ${sprites.length}`);

// ---------- 2. Repartir en mosaico continuo ----------
const cell = TILE / CELLS;
const layers = [];
// Orden barajado para que no se repita la misma secuencia por filas.
const order = [];
while (order.length < CELLS * CELLS) order.push(...[...sprites.keys()].sort(() => rand() - 0.5));
let k = 0;
for (let cy = 0; cy < CELLS; cy++)
  for (let cx = 0; cx < CELLS; cx++) {
    const sp = sprites[order[k++]];
    const angle = Math.round((rand() - 0.5) * 36); // ±18°
    const rotated = await sharp(sp.raw, { raw: { width: sp.w, height: sp.h, channels: 4 } })
      .rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer({ resolveWithObject: true });
    const { width: rw, height: rh } = rotated.info;
    // Filas alternas desplazadas media celda (trama en tresbolillo, menos "cuadrícula").
    const offset = cy % 2 ? cell / 2 : 0;
    const cxp = cx * cell + offset + cell / 2 + (rand() - 0.5) * cell * 0.45;
    const cyp = cy * cell + cell / 2 + (rand() - 0.5) * cell * 0.45;
    const left = Math.round(cxp - rw / 2), top = Math.round(cyp - rh / 2);
    // Envoltura toroidal: copias desplazadas ±TILE para que los bordes encajen.
    for (const dx of [-TILE, 0, TILE])
      for (const dy of [-TILE, 0, TILE]) {
        const l = left + dx, t = top + dy;
        if (l + rw <= 0 || t + rh <= 0 || l >= TILE || t >= TILE) continue;
        // sharp no admite composiciones fuera del lienzo: se recorta la parte visible.
        const ex = Math.max(0, -l), ey = Math.max(0, -t);
        const ew = Math.min(rw - ex, TILE - Math.max(l, 0)), eh = Math.min(rh - ey, TILE - Math.max(t, 0));
        if (ew <= 0 || eh <= 0) continue;
        const piece = await sharp(rotated.data).extract({ left: ex, top: ey, width: ew, height: eh }).png().toBuffer();
        layers.push({ input: piece, left: Math.max(l, 0), top: Math.max(t, 0) });
      }
  }

await sharp({ create: { width: TILE, height: TILE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
  .composite(layers)
  .webp({ quality: 82, alphaQuality: 90, effort: 6 })
  .toFile(OUT);
console.log(`${OUT} · ${TILE}×${TILE} · ${(statSync(OUT).size / 1024).toFixed(1)} KB · ${layers.length} capas`);
