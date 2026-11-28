import { db, type ImageKind, type StoredImage } from '../db/db';
import { uid } from './util';

/** Reduce la foto a 2048 px como máximo y la guarda en JPEG (respeta la orientación EXIF). */
export async function normalizePhoto(file: Blob, max = 2048): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo leer la foto'))), 'image/jpeg', 0.88));
  return { blob, width: w, height: h };
}

export async function saveImage(
  blob: Blob, kind: ImageKind, owner: { type: StoredImage['ownerType']; id: string }, width: number, height: number,
): Promise<string> {
  const id = uid();
  await db.images.add({ id, blob, kind, ownerType: owner.type, ownerId: owner.id, width, height });
  return id;
}

/** URLs de objeto con caché sencilla, para no recrearlas en cada render. */
const urlCache = new Map<string, string>();
export async function imageUrl(id?: string): Promise<string | undefined> {
  if (!id) return undefined;
  const hit = urlCache.get(id);
  if (hit) return hit;
  const img = await db.images.get(id);
  if (!img) return undefined;
  const url = URL.createObjectURL(img.blob);
  urlCache.set(id, url);
  return url;
}

export function forgetImageUrl(id: string) {
  const url = urlCache.get(id);
  if (url) URL.revokeObjectURL(url);
  urlCache.delete(id);
}

export const extFor = (type: string) =>
  type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
