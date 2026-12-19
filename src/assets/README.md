# `src/assets/` — Assets oficiales de marca

| Carpeta | Maestro (Canva) | Optimizado (lo que importa el código) | Uso |
|---|---|---|---|
| `bg/` | `bg-trama-scout.svg` | `bg-trama-scout.webp` (780×684, mosaico 390×342 css px) | Trama de fondo de todas las vistas |
| `illustrations/` | `scouts-mapa.png`, `scouts-votando.png`, `scouts-resultados.png` | `.webp` (mismo tamaño, alfa) | Cabecera de Inicio, Papeleta y Resultados |
| `logos/` | `banner-sistema-impulso.svg` | `.webp` 960 px | Banner "Sistema IMPULSO" (ya inclinado, con la mano) |
| `logos/` | `logo-scouts-colombia.svg`, `logo-red-jovenes.svg`, `logo-antioquia-scout.svg` | `.webp` (blancos, alfa) | Recuadro institucional y pie dorado |
| `icons/` | `icon-votar.svg`, `icon-agenda.svg`, `icon-palabra.svg`, `icon-proyectos.svg` | `.webp` 224 px | Botones dorados de Inicio |

- Los SVG exportados de Canva traen PNG incrustados en base64 (pesan 60–200 KB cada uno), por eso se rasterizan a WebP.
- El banner trae un rectángulo blanco de fondo que el script elimina.
- El único punto de importación es `index.ts`. Los maestros no entran al bundle.

## Cómo reemplazar un asset

1. Sustituir el maestro **conservando el nombre**.
2. `npm install --no-save sharp && node scripts/optimize-assets.mjs` (regenera todos los `.webp`).
3. Si cambian las proporciones, actualizar `width`/`height` en `index.ts`.
