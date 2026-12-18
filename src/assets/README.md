# `src/assets/` — Slots de marca

Todos los archivos de esta carpeta son **PROVISIONALES** (marcadores SVG simples) hasta recibir los
assets oficiales del manual de marca (decisión abierta **D11** en `ARCHITECTURE.md` §16).

| Slot | Archivo | Uso | Formato recomendado |
|---|---|---|---|
| Trama de fondo | `pattern/scout-pattern.svg` | Fondo morado de todas las vistas de votante (`.bg-scout-pattern`) | SVG en mosaico, trazos blancos con opacidad ≤ 10 %, fondo transparente |
| Ilustración superior | `illustrations/hero-rovers.svg` | Cabecera de Inicio | SVG o WebP ≤ 120 KB, proporción ~ 2:1 |
| Logo Scouts de Colombia | `logos/scouts-colombia.svg` | Bloque de logos en Inicio | SVG (preferido) o PNG/WebP con transparencia |
| Logo Red de Jóvenes | `logos/red-jovenes.svg` | Bloque de logos en Inicio | SVG / WebP |
| Logo Antioquia Scout | `logos/antioquia-scout.svg` | Pie dorado de Inicio | SVG / WebP |

## Cómo reemplazar

1. Sustituir el archivo **conservando el nombre**: no hay que tocar código.
2. Si cambia el nombre o la extensión (p. ej. `.webp`), actualizar **solo** `src/assets/index.ts`.
3. Los componentes reservan el espacio con tamaño fijo (`object-contain`), así que un logo con otra
   proporción no rompe el layout.
4. Los colores viven en `src/index.css` (bloque `@theme`), no aquí.

> Respetar el peso: la app se usa con datos móviles en un auditorio. Optimizar SVG (SVGO) y comprimir WebP.
