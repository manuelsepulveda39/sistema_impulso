#!/usr/bin/env node
// =====================================================================
// Sistema IMPULSO · Optimización de assets de marca (src/assets)
//
// Los originales (PNG y SVG exportados de Canva, que traen PNG incrustados en
// base64) se conservan como MAESTROS. Este script genera a su lado versiones
// .webp con canal alfa, a 2–3× su tamaño máximo en pantalla, y son las únicas
// que importa el código (src/assets/index.ts).
//
// Uso (sharp NO es dependencia del proyecto; se instala sin tocar package.json):
//   npm install --no-save sharp
//   node scripts/optimize-assets.mjs                      (todos)
//   node scripts/optimize-assets.mjs logos/logo-red-jovenes.svg   (solo los indicados)
// =====================================================================
import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

let sharp;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.error('Falta sharp. Ejecuta: npm install --no-save sharp');
  process.exit(1);
}

const ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '../src/assets');

/** src → { width en px de salida, quality, preprocess opcional del SVG } */
const JOBS = [
  // Ilustraciones de cabecera (PNG RGBA ~400 px: no se amplían)
  { src: 'illustrations/scouts-mapa.png', quality: 84 },
  { src: 'illustrations/scouts-votando.png', quality: 84 },
  { src: 'illustrations/scouts-resultados.png', quality: 84 },
  // Banner: Canva añade un rectángulo blanco de fondo a todo el lienzo → se elimina.
  {
    src: 'logos/banner-sistema-impulso.svg',
    width: 960,
    quality: 86,
    svg: (s) => s.replace(/<path fill="#ffffff" d="M 0 0\.140625 L 208\.503906 0\.140625 L 208\.503906 77\.859375 L 0 77\.859375 Z M 0 0\.140625 "[^>]*\/>/, ''),
  },
  { src: 'logos/logo-scouts-colombia.svg', width: 640, quality: 88 },
  // trim: el lienzo original trae ~40 % de margen transparente → el logo se veía diminuto.
  { src: 'logos/logo-red-jovenes.svg', width: 520, quality: 88, trim: true },
  { src: 'logos/logo-antioquia-scout.svg', width: 520, quality: 88 },
  { src: 'icons/icon-votar.svg', width: 224, quality: 86 },
  { src: 'icons/icon-agenda.svg', width: 224, quality: 86 },
  { src: 'icons/icon-palabra.svg', width: 224, quality: 86 },
  { src: 'icons/icon-proyectos.svg', width: 224, quality: 86 },
  // Trama ORIGINAL (maestro de scripts/build-seamless-pattern.mjs, que genera la versión continua).
  { src: 'bg/bg-trama-scout.svg', width: 780, quality: 80 },
];

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
let before = 0;
let after = 0;

const ONLY = process.argv.slice(2);
for (const job of JOBS.filter((j) => !ONLY.length || ONLY.includes(j.src))) {
  const input = resolve(ASSETS, job.src);
  const output = input.replace(/\.(png|svg)$/i, '.webp');
  let source = readFileSync(input);
  if (job.svg) {
    const original = source.toString('utf8');
    const patched = job.svg(original);
    if (patched === original) throw new Error(`${job.src}: el preprocesado no encontró lo que debía quitar (¿cambió el archivo?)`);
    source = Buffer.from(patched, 'utf8');
  }
  const isSvg = job.src.endsWith('.svg');
  // density alta para rasterizar el SVG con nitidez y luego reducir.
  let img = sharp(source, isSvg ? { density: 288 } : {});
  if (job.trim) img = sharp(await img.trim({ threshold: 1 }).png().toBuffer());
  if (job.width) img = img.resize({ width: job.width, withoutEnlargement: !isSvg });
  const info = await img.webp({ quality: job.quality, alphaQuality: 90, effort: 6, smartSubsample: true }).toFile(output);
  const sizeIn = statSync(input).size;
  before += sizeIn;
  after += info.size;
  console.log(`${job.src.padEnd(38)} ${kb(sizeIn).padStart(9)} → ${output.split(/[\\/]/).slice(-2).join('/').padEnd(34)} ${kb(info.size).padStart(8)}  ${info.width}×${info.height}`);
}
console.log(`\nTotal: ${kb(before)} → ${kb(after)} (${Math.round((1 - after / before) * 100)} % menos)`);
