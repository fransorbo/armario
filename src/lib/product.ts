import type { Material } from '../db/db';
import { NAMED_COLORS } from './colors';

/** Datos de una ficha de producto de una tienda online. */
export interface ProductInfo {
  url: string;
  store?: string;
  name?: string;
  brand?: string;
  price?: number;
  currency?: string;
  imageUrls: string[];
  composition?: string;
  materials: Material[];
  colorName?: string;      // tal como lo llama la tienda
  colorPrimary?: string;   // traducido a nuestra paleta, si encaja
  size?: string;
  description?: string;
  source: string[];        // qué fuentes de la página se usaron
}

/* ---------- utilidades ---------- */

const TRACKING = /^(utm_|fbclid|gclid|mc_|_ga|igshid|si$)/i;

/** Quita parámetros de seguimiento (utm_…) del enlace. */
export function cleanUrl(raw: string): string {
  const u = new URL(raw.trim());
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.hash = '';
  return u.toString();
}

/** Extrae el primer enlace http(s) de un texto pegado (p. ej. "Mira esto: https://…"). */
export function findUrl(text: string): string | undefined {
  return text.match(/https?:\/\/[^\s<>"']+/i)?.[0];
}

const STORES: Record<string, string> = {
  uniqlo: 'Uniqlo', zara: 'Zara', mango: 'Mango', hm: 'H&M', cos: 'COS', massimodutti: 'Massimo Dutti',
  pullandbear: 'Pull&Bear', bershka: 'Bershka', stradivarius: 'Stradivarius', elcorteingles: 'El Corte Inglés',
  arket: 'Arket', asos: 'ASOS', zalando: 'Zalando', levi: "Levi's", nike: 'Nike', adidas: 'Adidas',
};

export function storeFromUrl(url: string): string | undefined {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const key = Object.keys(STORES).find((k) => host.split('.').includes(k) || host.startsWith(k));
  if (key) return STORES[key];
  const base = host.split('.').slice(-2, -1)[0];
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : undefined;
}

const decodeEntities = (s: string) => s
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/* ---------- composición ---------- */

const MATERIAL_ALIASES: [RegExp, string][] = [
  [/cachemir[ae]?|cashmere/i, 'cachemir'],
  [/merino/i, 'lana merino'],
  [/^lana|wool/i, 'lana'],
  [/algod[oó]n org[aá]nico|organic cotton/i, 'algodón orgánico'],
  [/algod[oó]n|cotton/i, 'algodón'],
  [/poli[eé]ster reciclado|recycled polyester/i, 'poliéster reciclado'],
  [/poli[eé]ster|polyester/i, 'poliéster'],
  [/nail[oó]n|nylon|poliamida|polyamide/i, 'nailon'],
  [/elastano|elastane|spandex|lycra/i, 'elastano'],
  [/viscosa|viscose|ray[oó]n/i, 'viscosa'],
  [/lyocell|tencel/i, 'lyocell'],
  [/modal/i, 'modal'],
  [/acr[ií]lic[oa]|acrylic/i, 'acrílico'],
  [/lino|linen/i, 'lino'],
  [/seda|silk/i, 'seda'],
  [/mohair/i, 'mohair'],
  [/alpaca/i, 'alpaca'],
  [/piel|cuero|leather/i, 'cuero'],
  [/ante|suede/i, 'ante'],
  [/plum[oó]n|down/i, 'plumón'],
];

function normalizeMaterial(name: string): string {
  const n = name.trim();
  for (const [re, out] of MATERIAL_ALIASES) if (re.test(n)) return out;
  return n.toLowerCase();
}

/**
 * "85% Lana, 15% Cachemira" → [{lana, 85}, {cachemir, 15}].
 * Si hay varias partes ("Cuerpo: … Forro: …"), se usa la primera (el tejido exterior).
 */
export function parseComposition(text?: string): Material[] {
  if (!text) return [];
  const clean = decodeEntities(text.replace(/<[^>]+>/g, ' '));
  const first = clean.split(/\b(?:forro|lining|bolsillo|pocket|relleno|filling)\b/i)[0];
  const out: Material[] = [];
  const re = /(\d{1,3}(?:[.,]\d+)?)\s*%\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ ]*?)(?=\s*(?:[,;/.]|\d|$|\b(?:y|and)\b))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(first))) {
    const name = normalizeMaterial(m[2]);
    const pct = Math.round(Number(m[1].replace(',', '.')));
    const prev = out.find((x) => x.name === name);
    if (prev) prev.pct = (prev.pct ?? 0) + pct;
    else out.push({ name, pct });
  }
  return out;
}

/** Nombre de color de la tienda → color de nuestra paleta (si coincide). */
export function mapColorName(storeColor?: string): string | undefined {
  if (!storeColor) return undefined;
  const s = stripAccents(storeColor.toLowerCase()).replace(/^\d+\s*/, '').trim();
  // Primero expresiones compuestas ("azul claro"), luego los nombres de la paleta
  const aliases: Record<string, string> = {
    navy: 'azul marino', marino: 'azul marino', black: 'negro', white: 'blanco', grey: 'gris', gray: 'gris',
    'off white': 'crudo', ecru: 'crudo', cream: 'crudo', crema: 'crudo', brown: 'marrón', green: 'verde', olive: 'verde oliva',
    blue: 'azul', red: 'rojo', pink: 'rosa', khaki: 'caqui', kaki: 'caqui', wine: 'burdeos', vino: 'burdeos',
    yellow: 'amarillo', orange: 'naranja', purple: 'morado', 'light blue': 'celeste', 'azul claro': 'celeste',
    'azul cielo': 'celeste', 'gris marengo': 'gris oscuro', antracita: 'gris oscuro', 'gris jaspeado': 'gris',
  };
  const key = Object.keys(aliases).sort((a, b) => b.length - a.length).find((k) => s.includes(k));
  const names = NAMED_COLORS.map((c) => c.name).sort((a, b) => b.length - a.length);
  const hit = names.find((n) => s.includes(stripAccents(n)));
  if (key && (!hit || key.length >= hit.length)) return aliases[key];
  return hit ?? (key ? aliases[key] : undefined);
}

/* ---------- lectura de la página ---------- */

function meta(html: string, prop: string): string | undefined {
  const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${prop}["'][^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return content ? decodeEntities(content).trim() : undefined;
}

function jsonLdProducts(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      const data = JSON.parse(m[1].trim());
      const stack = Array.isArray(data) ? [...data] : [data];
      while (stack.length) {
        const x = stack.pop();
        if (!x || typeof x !== 'object') continue;
        if (Array.isArray(x)) { stack.push(...x); continue; }
        const type = (x as Record<string, unknown>)['@type'];
        if (type === 'Product' || (Array.isArray(type) && type.includes('Product')) || type === 'ProductGroup') out.push(x as Record<string, unknown>);
        if ((x as Record<string, unknown>)['@graph']) stack.push((x as Record<string, unknown>)['@graph']);
        if ((x as Record<string, unknown>).hasVariant) stack.push((x as Record<string, unknown>).hasVariant);
      }
    } catch { /* JSON-LD mal formado: se ignora */ }
  }
  return out;
}

const str = (v: unknown): string | undefined =>
  typeof v === 'string' ? v : v && typeof v === 'object' && 'name' in v ? str((v as { name: unknown }).name) : undefined;
const arr = <T>(v: T | T[] | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v]);

/** Lector genérico: JSON-LD (schema.org/Product) y etiquetas Open Graph. */
function parseGeneric(html: string, url: string): ProductInfo {
  const info: ProductInfo = { url, imageUrls: [], materials: [], source: [] };
  const ld = jsonLdProducts(html)[0];
  if (ld) {
    info.source.push('json-ld');
    info.name = str(ld.name);
    info.brand = str(ld.brand);
    info.colorName = str(ld.color);
    info.description = str(ld.description);
    const material = str(ld.material);
    if (material) info.composition = material;
    for (const img of arr(ld.image as unknown)) {
      const u = typeof img === 'string' ? img : str((img as { url?: unknown })?.url) ?? (img as { contentUrl?: string })?.contentUrl;
      if (u) info.imageUrls.push(u);
    }
    const offer = arr(ld.offers as unknown)[0] as Record<string, unknown> | undefined;
    const offerList = offer && offer.offers ? arr(offer.offers as unknown)[0] as Record<string, unknown> : offer;
    const price = offerList?.price ?? offerList?.lowPrice;
    if (price != null) info.price = Number(String(price).replace(',', '.'));
    info.currency = str(offerList?.priceCurrency);
  }
  const ogTitle = meta(html, 'og:title');
  const ogImage = meta(html, 'og:image') ?? meta(html, 'og:image:secure_url');
  if (ogTitle || ogImage) info.source.push('open-graph');
  info.name ??= ogTitle?.replace(/\s*[|–-]\s*[^|–-]+$/, '').trim();
  if (ogImage && !info.imageUrls.includes(ogImage)) info.imageUrls.push(ogImage);
  const p = meta(html, 'product:price:amount') ?? meta(html, 'og:price:amount');
  if (info.price == null && p) info.price = Number(p.replace(',', '.'));
  info.currency ??= meta(html, 'product:price:currency') ?? meta(html, 'og:price:currency');
  info.brand ??= meta(html, 'product:brand') ?? meta(html, 'og:site_name');
  info.description ??= meta(html, 'og:description');
  return info;
}

/** Uniqlo: los datos completos están en window.__PRELOADED_STATE__. */
function parseUniqlo(html: string, url: string, info: ProductInfo) {
  const m = html.match(/window\.__PRELOADED_STATE__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/);
  if (!m) return;
  let state: unknown;
  try { state = JSON.parse(m[1]); } catch { return; }
  type UqProduct = {
    name?: string; composition?: string; colors?: { displayCode: string; name: string }[];
    sizes?: { displayCode: string; name: string }[]; prices?: { base?: { value?: number; currency?: { code?: string } }; promo?: { value?: number } | null };
    images?: { main?: Record<string, { image?: string }>; sub?: { image?: string; model?: unknown[] }[] }; longDescription?: string;
  };
  let product: UqProduct | undefined;
  (function walk(o: unknown, depth: number) {
    if (product || !o || typeof o !== 'object' || depth > 8) return;
    const r = o as Record<string, unknown>;
    if (typeof r.composition === 'string' && typeof r.name === 'string' && Array.isArray(r.colors)) { product = r as UqProduct; return; }
    for (const k of Object.keys(r)) walk(r[k], depth + 1);
  })(state, 0);
  if (!product) return;
  info.source.push('uniqlo');
  const q = new URL(url).searchParams;
  const color = product.colors?.find((c) => c.displayCode === q.get('colorDisplayCode')) ?? product.colors?.[0];
  const size = product.sizes?.find((s) => s.displayCode === q.get('sizeDisplayCode'));
  info.name = product.name;
  info.brand = 'Uniqlo';
  info.composition = product.composition;
  info.price = product.prices?.promo?.value ?? product.prices?.base?.value ?? info.price;
  info.currency = product.prices?.base?.currency?.code ?? info.currency;
  info.colorName = color?.name;
  info.size = size?.name;
  // Orden: foto del color elegido, fotos de la prenda sola (sin modelo), resto
  const colorImg = color && product.images?.main?.[color.displayCode]?.image;
  const sub = product.images?.sub ?? [];
  const flat = sub.filter((x) => !x.model?.length && x.image).map((x) => x.image!);
  const withModel = sub.filter((x) => x.model?.length && x.image).map((x) => x.image!);
  info.imageUrls = [...new Set([colorImg, ...flat, ...info.imageUrls, ...withModel].filter((u): u is string => !!u))];
}

/** Lee una ficha de producto a partir del HTML de la página. */
export function parseProductHtml(html: string, rawUrl: string): ProductInfo {
  const url = cleanUrl(rawUrl);
  const info = parseGeneric(html, url);
  if (/(^|\.)uniqlo\.com$/i.test(new URL(url).hostname)) parseUniqlo(html, rawUrl, info);
  info.store = storeFromUrl(url);
  info.brand ??= info.store;
  info.materials = parseComposition(info.composition);
  info.colorPrimary = mapColorName(info.colorName);
  info.imageUrls = info.imageUrls.map((u) => new URL(u, url).toString());
  if (info.name) info.name = decodeEntities(info.name);
  return info;
}
