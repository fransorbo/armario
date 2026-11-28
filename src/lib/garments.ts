import { db, getSettings, type Garment, type QueueItem } from '../db/db';
import { processImage } from '../ai/client';
import { normalizePhoto, saveImage, forgetImageUrl } from './images';
import { uid, isoDate } from './util';

export function emptyGarment(): Garment {
  const now = Date.now();
  return {
    id: uid(), name: '', category: 'top', materials: [], seasons: [], occasions: [],
    status: 'disponible', imageIds: {}, archived: 0, currency: 'EUR', createdAt: now, updatedAt: now,
  };
}

/* ---------- Cola de alta (una o muchas fotos) ---------- */

export async function enqueuePhotos(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const f of files) {
    const id = uid();
    const { blob, width, height } = await normalizePhoto(f);
    const originalId = await saveImage(blob, 'original', { type: 'queue', id }, width, height);
    await db.queue.add({ id, createdAt: Date.now() + ids.length, state: 'pendiente', originalId });
    ids.push(id);
  }
  void runQueue();
  return ids;
}

type QueueListener = (itemId: string, stage: string, pct?: number) => void;
const listeners = new Set<QueueListener>();
export const onQueueProgress = (l: QueueListener) => { listeners.add(l); return () => { listeners.delete(l); }; };

let running = false;
/** Procesa en orden los elementos pendientes. Se reanuda al abrir la app. */
export async function runQueue() {
  if (running) return;
  running = true;
  try {
    // Lo que quedó "procesando" si se cerró la app vuelve a la cola
    await db.queue.where('state').equals('procesando').modify({ state: 'pendiente' });
    for (;;) {
      const item = await db.queue.where('state').equals('pendiente').sortBy('createdAt').then((r) => r[0]);
      if (!item) break;
      await processQueueItem(item);
    }
  } finally {
    running = false;
  }
}

async function processQueueItem(item: QueueItem) {
  await db.queue.update(item.id, { state: 'procesando', error: undefined });
  try {
    const settings = await getSettings();
    const original = await db.images.get(item.originalId);
    if (!original) throw new Error('Falta la foto original');
    const r = await processImage(original.blob, { removeBg: settings.aiBgRemoval, embed: settings.aiTagging },
      (stage, pct) => listeners.forEach((l) => l(item.id, stage, pct)));
    const owner = { type: 'queue' as const, id: item.id };
    const cutoutId = await saveImage(r.cutout, 'cutout', owner, r.cutoutW, r.cutoutH);
    const thumbId = await saveImage(r.thumb, 'thumb', owner, r.thumbW, r.thumbH);
    const draft: Partial<Garment> = {
      colors: r.colors,
      colorPrimary: r.colors[0]?.name,
      colorSecondary: r.colors[1] && r.colors[1].share >= 0.15 ? r.colors[1].name : undefined,
      ai: {},
    };
    if (r.colors[0]) draft.ai!.colorPrimary = { value: r.colors[0].name, confidence: r.colors[0].share };
    if (r.embedding) {
      // Las etiquetas precalculadas (~225 KB) solo se cargan cuando hacen falta
      const { classify, suggestionsToDraft, EMBEDDING_MODEL } = await import('./classify');
      const { draft: d, ai } = suggestionsToDraft(classify(r.embedding));
      Object.assign(draft, d);
      Object.assign(draft.ai!, ai);
      await db.embeddings.put({ id: `queue:${item.id}`, ownerId: item.id, ownerType: 'garment', model: EMBEDDING_MODEL, vector: r.embedding });
    }
    // Si viene de una tienda, sus datos (nombre, tipo, composición, color…) mandan sobre la IA
    if (item.productDraft) Object.assign(draft, item.productDraft);
    await db.queue.update(item.id, { state: 'listo', cutoutId, thumbId, draft });
  } catch (e) {
    await db.queue.update(item.id, { state: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}

export async function retryQueueItem(id: string) {
  await db.queue.update(id, { state: 'pendiente', error: undefined });
  void runQueue();
}

/** Descarta un elemento de la cola y sus imágenes. */
export async function discardQueueItem(id: string) {
  await db.transaction('rw', db.queue, db.images, db.embeddings, async () => {
    const imgs = await db.images.where('[ownerType+ownerId]').equals(['queue', id]).toArray();
    imgs.forEach((i) => forgetImageUrl(i.id));
    await db.images.bulkDelete(imgs.map((i) => i.id));
    await db.embeddings.delete(`queue:${id}`);
    await db.queue.delete(id);
  });
}

/** Convierte un elemento revisado de la cola en prenda. */
export async function confirmQueueItem(itemId: string, garment: Garment) {
  await db.transaction('rw', db.queue, db.images, db.embeddings, db.garments, async () => {
    const item = await db.queue.get(itemId);
    if (!item) throw new Error('Elemento no encontrado');
    const imgs = await db.images.where('[ownerType+ownerId]').equals(['queue', itemId]).toArray();
    for (const img of imgs) await db.images.update(img.id, { ownerType: 'garment', ownerId: garment.id });
    garment.imageIds = { original: item.originalId, cutout: item.cutoutId, thumb: item.thumbId };
    const emb = await db.embeddings.get(`queue:${itemId}`);
    if (emb) {
      await db.embeddings.delete(emb.id);
      await db.embeddings.put({ ...emb, id: garment.id, ownerId: garment.id });
    }
    markAccepted(garment);
    await saveGarment(garment);
    await db.queue.delete(itemId);
  });
}

/* ---------- Prendas ---------- */

/** Registra si aceptaste o cambiaste lo que sugirió la IA (sirve para medir su acierto). */
function markAccepted(g: Garment) {
  for (const [field, s] of Object.entries(g.ai ?? {})) {
    s.accepted = (g as unknown as Record<string, unknown>)[field] === s.value;
  }
}

export async function saveGarment(g: Garment) {
  const prev = await db.garments.get(g.id);
  const now = Date.now();
  const next: Garment = { ...g, name: g.name.trim() || 'Sin nombre', updatedAt: now };
  if (!prev || prev.status !== g.status) next.statusSince = isoDate();
  await db.garments.put(next);
}

/** Cambia la foto de una prenda existente y vuelve a calcular recorte y colores. */
export async function replaceGarmentPhoto(g: Garment, file: File, onProgress?: (s: string, p?: number) => void): Promise<Garment> {
  const settings = await getSettings();
  const { blob, width, height } = await normalizePhoto(file);
  const r = await processImage(blob, { removeBg: settings.aiBgRemoval, embed: settings.aiTagging }, onProgress);
  const owner = { type: 'garment' as const, id: g.id };
  const old = await db.images.where('[ownerType+ownerId]').equals(['garment', g.id]).toArray();
  const ids = {
    original: await saveImage(blob, 'original', owner, width, height),
    cutout: await saveImage(r.cutout, 'cutout', owner, r.cutoutW, r.cutoutH),
    thumb: await saveImage(r.thumb, 'thumb', owner, r.thumbW, r.thumbH),
  };
  old.forEach((i) => forgetImageUrl(i.id));
  await db.images.bulkDelete(old.map((i) => i.id));
  if (r.embedding) {
    const { EMBEDDING_MODEL } = await import('./classify');
    await db.embeddings.put({ id: g.id, ownerId: g.id, ownerType: 'garment', model: EMBEDDING_MODEL, vector: r.embedding });
  }
  return { ...g, imageIds: ids, colors: r.colors, colorPrimary: r.colors[0]?.name ?? g.colorPrimary };
}

/**
 * Borrar de verdad solo si nunca se registró su uso; si no, se archiva para no
 * romper el historial ni el coste por uso.
 */
export async function removeGarment(id: string): Promise<'archived' | 'deleted'> {
  const used = await db.wearLogs.where('garmentIds').equals(id).count();
  if (used > 0) {
    await db.garments.update(id, { archived: 1, updatedAt: Date.now() });
    return 'archived';
  }
  await db.transaction('rw', db.garments, db.images, db.embeddings, async () => {
    const imgs = await db.images.where('[ownerType+ownerId]').equals(['garment', id]).toArray();
    imgs.forEach((i) => forgetImageUrl(i.id));
    await db.images.bulkDelete(imgs.map((i) => i.id));
    await db.embeddings.delete(id);
    await db.garments.delete(id);
  });
  return 'deleted';
}
