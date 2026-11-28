import type { ColorInfo } from '../db/db';

/** Colores con nombre en español. El color detectado se asigna al más cercano (ΔE en Lab). */
export const NAMED_COLORS: { name: string; hex: string }[] = [
  { name: 'negro', hex: '#151515' },
  { name: 'gris oscuro', hex: '#45474b' },
  { name: 'gris', hex: '#8b8d90' },
  { name: 'gris claro', hex: '#c9cacc' },
  { name: 'blanco', hex: '#f5f5f2' },
  { name: 'crudo', hex: '#ece4d4' },
  { name: 'beige', hex: '#d6c4a3' },
  { name: 'camel', hex: '#b68650' },
  { name: 'marrón', hex: '#6b4a32' },
  { name: 'chocolate', hex: '#3e2a20' },
  { name: 'caqui', hex: '#8d8459' },
  { name: 'verde oliva', hex: '#5a5f34' },
  { name: 'verde', hex: '#2f7d4a' },
  { name: 'verde botella', hex: '#1f3d2b' },
  { name: 'verde menta', hex: '#a6dcc3' },
  { name: 'azul marino', hex: '#1c2640' },
  { name: 'azul', hex: '#2d5aa8' },
  { name: 'azul denim', hex: '#4a6787' },
  { name: 'celeste', hex: '#9cc3e4' },
  { name: 'turquesa', hex: '#2aa5a0' },
  { name: 'morado', hex: '#5d3a7a' },
  { name: 'lila', hex: '#b9a3d6' },
  { name: 'rosa', hex: '#e7a3b6' },
  { name: 'fucsia', hex: '#c93a7c' },
  { name: 'rojo', hex: '#c22f2f' },
  { name: 'burdeos', hex: '#6d1f2c' },
  { name: 'naranja', hex: '#e07a2e' },
  { name: 'teja', hex: '#a9502f' },
  { name: 'amarillo', hex: '#e8c53a' },
  { name: 'mostaza', hex: '#c49a2a' },
];

export type RGB = [number, number, number];
export type Lab = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

function srgbToLinear(c: number) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function rgbToLab([r, g, b]: RGB): Lab {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const dist2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

const NAMED_LAB = NAMED_COLORS.map((c) => ({ ...c, lab: rgbToLab(hexToRgb(c.hex)) }));

export function nearestColorName(rgb: RGB): string {
  const lab = rgbToLab(rgb);
  let best = NAMED_LAB[0], bd = Infinity;
  for (const c of NAMED_LAB) {
    const d = dist2(lab, c.lab);
    if (d < bd) { bd = d; best = c; }
  }
  return best.name;
}

/**
 * Colores dominantes de una imagen con transparencia (la prenda recortada).
 * k-means en espacio Lab sobre una muestra de píxeles opacos. Determinista.
 */
export function dominantColors(data: Uint8ClampedArray, k = 4, maxSamples = 6000): ColorInfo[] {
  const px: RGB[] = [];
  const total = data.length / 4;
  const step = Math.max(1, Math.floor(total / (maxSamples * 3)));
  for (let i = 0; i < total; i += step) {
    if (data[i * 4 + 3] < 200) continue;
    px.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
    if (px.length >= maxSamples) break;
  }
  if (!px.length) return [];
  const labs = px.map(rgbToLab);
  k = Math.min(k, labs.length);

  // Inicialización determinista: puntos repartidos por luminosidad
  const order = labs.map((l, i) => [l[0], i] as const).sort((a, b) => a[0] - b[0]);
  let centers: number[][] = Array.from({ length: k }, (_, j) => [...labs[order[Math.floor(((j + 0.5) / k) * order.length)][1]]]);
  const assign = new Int32Array(labs.length);

  for (let it = 0; it < 15; it++) {
    let moved = false;
    for (let i = 0; i < labs.length; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = dist2(labs[i], centers[c]);
        if (d < bd) { bd = d; best = c; }
      }
      if (assign[i] !== best) { assign[i] = best; moved = true; }
    }
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < labs.length; i++) {
      const s = sums[assign[i]];
      s[0] += labs[i][0]; s[1] += labs[i][1]; s[2] += labs[i][2]; s[3]++;
    }
    centers = sums.map((s, c) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : centers[c]));
    if (!moved && it > 0) break;
  }

  // Media RGB de cada grupo (para el hex que se muestra)
  const rgbSums = centers.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < px.length; i++) {
    const s = rgbSums[assign[i]];
    s[0] += px[i][0]; s[1] += px[i][1]; s[2] += px[i][2]; s[3]++;
  }
  const groups = rgbSums
    .filter((s) => s[3] > 0)
    .map((s) => {
      const rgb: RGB = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
      return { hex: rgbToHex(rgb), name: nearestColorName(rgb), share: s[3] / px.length };
    });

  // Fusionar grupos con el mismo nombre y ordenar por proporción
  const merged = new Map<string, ColorInfo>();
  for (const g of groups) {
    const m = merged.get(g.name);
    if (m) m.share += g.share;
    else merged.set(g.name, { ...g });
  }
  return [...merged.values()]
    .sort((a, b) => b.share - a.share)
    .map((c) => ({ ...c, share: Math.round(c.share * 100) / 100 }));
}
