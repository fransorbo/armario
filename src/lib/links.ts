import { db, getSettings, type Garment } from '../db/db';
import { cleanUrl, parseProductHtml, type ProductInfo } from './product';
import { normalizePhoto, saveImage } from './images';
import { runQueue } from './garments';
import { SUBCATEGORIES } from './taxonomy';
import { uid } from './util';

/** Tu Worker de Cloudflare (worker/). Se puede cambiar en Ajustes. */
export const DEFAULT_LINK_PROXY = 'https://armario-enlaces.armario-enlaces.workers.dev';

/** Dirección del intermediario: en desarrollo, el de Vite; en la app publicada, tu Worker. */
export async function proxyBase(): Promise<string | undefined> {
  if (import.meta.env.DEV) return '/__proxy';
  const s = await getSettings();
  return (s.linkProxyUrl?.trim() || DEFAULT_LINK_PROXY).replace(/\/+$/, '');
}

export class NoProxyError extends Error {
  constructor() { super('Falta configurar el servicio para leer enlaces (Ajustes → Leer enlaces de tiendas).'); }
}

async function viaProxy(url: string): Promise<Response> {
  const base = await proxyBase();
  if (!base) throw new NoProxyError();
  let res: Response;
  try {
    res = await fetch(`${base}?url=${encodeURIComponent(url)}`);
  } catch {
    throw new Error('No hay conexión con el servicio de enlaces. ¿Tienes internet?');
  }
  if (!res.ok) throw new Error((await res.text().catch(() => '')) || `Error ${res.status}`);
  return res;
}

export async function readProduct(rawUrl: string): Promise<ProductInfo> {
  const url = cleanUrl(rawUrl);
  // Se pide con los parámetros originales (color y talla), sin los de seguimiento
  const res = await viaProxy(url);
  const html = await res.text();
  // Se usa el enlace original: la tienda puede redirigir y perder el color y la talla elegidos
  const info = parseProductHtml(html, url);
  if (!info.name && !info.imageUrls.length) throw new Error('No encontré datos de producto en esa página. Prueba con una foto o captura.');
  return info;
}

export async function fetchImage(url: string): Promise<Blob> {
  const res = await viaProxy(url);
  const blob = await res.blob();
  if (!blob.type.startsWith('image/')) throw new Error('La imagen del producto no se pudo descargar');
  return blob;
}

/** "Jersey corto cashmere…" → tipo jersey. El nombre de la tienda suele acertar más que la IA. */
const NAME_HINTS: [RegExp, string][] = [
  [/cuello alto|cuello vuelto|turtleneck/i, 'cuello-alto'],
  [/c[aá]rdigan|chaqueta de punto/i, 'cardigan'],
  [/sudadera con capucha|hoodie/i, 'capucha'],
  [/sudadera|sweatshirt/i, 'sudadera'],
  [/jersey|su[eé]ter|sweater|pullover|punto/i, 'jersey'],
  [/camiseta de tirantes|tank/i, 'tirantes'],
  [/camiseta.*manga larga|long sleeve/i, 'camiseta-ml'],
  [/camiseta|t-shirt|tee\b/i, 'camiseta'],
  [/\bpolo\b/i, 'polo'],
  [/sobrecamisa|overshirt/i, 'sobrecamisa'],
  [/blusa|blouse/i, 'blusa'],
  [/camisa|shirt/i, 'camisa'],
  [/vaquer|jeans?\b|denim/i, 'vaqueros'],
  [/chino/i, 'chino'],
  [/jogger|ch[aá]ndal|sweatpants/i, 'chandal'],
  [/bermuda|pantal[oó]n corto|shorts?\b/i, 'corto'],
  [/pantal[oó]n|trousers|pants/i, 'vestir'],
  [/falda|skirt/i, 'falda'],
  [/legging/i, 'leggings'],
  [/gabardina|trench/i, 'gabardina'],
  [/plum[ií]fero|acolchad|puffer|down jacket/i, 'plumifero'],
  [/abrigo|coat/i, 'abrigo'],
  [/americana|blazer/i, 'americana'],
  [/cazadora.*(piel|cuero)|leather jacket/i, 'cuero'],
  [/chaqueta vaquera|denim jacket/i, 'vaquera'],
  [/impermeable|rain|parka/i, 'impermeable'],
  [/chaleco|gilet|vest\b/i, 'chaleco'],
  [/vestido|dress/i, 'vestido'],
  [/\bmono\b|jumpsuit/i, 'mono'],
  [/zapatilla|sneaker|deportiva/i, 'zapatillas'],
  [/mocas[ií]n|loafer/i, 'mocasines'],
  [/botines|chelsea/i, 'botines'],
  [/\bbota/i, 'botas'],
  [/sandalia/i, 'sandalias'],
  [/zapato/i, 'zapatos'],
  [/bufanda|scarf/i, 'bufanda'],
  [/gorro|beanie/i, 'gorro'],
  [/gorra|cap\b/i, 'gorra'],
  [/cintur[oó]n|belt/i, 'cinturon'],
  [/mochila|backpack/i, 'mochila'],
  [/bolso|bag\b/i, 'bolso'],
];

export function subcategoryFromName(name?: string) {
  if (!name) return undefined;
  const id = NAME_HINTS.find(([re]) => re.test(name))?.[1];
  return SUBCATEGORIES.find((s) => s.id === id);
}

/** Datos de la tienda → campos de la prenda (solo los que la tienda da). */
export function productToDraft(p: ProductInfo): Partial<Garment> {
  const d: Partial<Garment> = {
    name: p.name, brand: p.brand, store: p.store, url: p.url, price: p.price,
    currency: p.currency, size: p.size, colorPrimary: p.colorPrimary,
  };
  if (p.materials.length) d.materials = p.materials;
  const sub = subcategoryFromName(p.name);
  if (sub) {
    Object.assign(d, {
      subcategory: sub.id, category: sub.category, seasons: [...sub.seasons],
      tempMin: sub.tempMin, tempMax: sub.tempMax, formality: sub.formality, volumeL: sub.volumeL,
    });
  }
  if (p.colorName && !p.colorPrimary) d.notes = `Color en la tienda: ${p.colorName}`;
  for (const k of Object.keys(d) as (keyof Garment)[]) if (d[k] === undefined) delete d[k];
  return d;
}

/** Descarga la foto del producto y la mete en la cola de revisión con los datos ya rellenos. */
export async function enqueueProduct(p: ProductInfo, imageUrl = p.imageUrls[0]): Promise<string> {
  if (!imageUrl) throw new Error('El producto no tiene foto');
  const blob = await fetchImage(imageUrl);
  const id = uid();
  const { blob: jpg, width, height } = await normalizePhoto(blob);
  const originalId = await saveImage(jpg, 'original', { type: 'queue', id }, width, height);
  await db.queue.add({ id, createdAt: Date.now(), state: 'pendiente', originalId, source: 'enlace', productDraft: productToDraft(p) });
  void runQueue();
  return id;
}
