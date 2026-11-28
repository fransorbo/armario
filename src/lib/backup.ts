import JSZip from 'jszip';
import { db, setSetting, type Garment, type StoredImage, type WearLog } from '../db/db';
import { CATEGORIES, PATTERNS, SEASONS, STATUSES, subById } from './taxonomy';
import { extFor } from './images';
import { isoDate } from './util';

export const BACKUP_FORMAT = 'armario-backup';
export const BACKUP_VERSION = 1;

/* ---------- CSV ---------- */

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const esc = (v: unknown) => {
    if (v == null) return '';
    const s = Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM para que Excel/Numbers lean bien las tildes
  return '﻿' + [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\r\n');
}

/** Filas legibles (en español) para CSV y Excel. */
export function garmentRows(garments: Garment[], logs: WearLog[]) {
  const wears = new Map<string, { n: number; last?: string }>();
  for (const l of logs) for (const id of l.garmentIds) {
    const w = wears.get(id) ?? { n: 0 };
    w.n++;
    if (!w.last || l.date > w.last) w.last = l.date;
    wears.set(id, w);
  }
  return garments.map((g) => {
    const w = wears.get(g.id) ?? { n: 0 };
    return {
      id: g.id,
      nombre: g.name,
      categoria: CATEGORIES[g.category],
      subcategoria: subById(g.subcategory)?.es ?? g.subcategory ?? '',
      marca: g.brand ?? '',
      composicion: g.materials.map((m) => (m.pct ? `${m.pct}% ${m.name}` : m.name)).join(', '),
      temporadas: g.seasons.map((s) => SEASONS[s]).join(', '),
      temp_min: g.tempMin ?? '',
      temp_max: g.tempMax ?? '',
      color_principal: g.colorPrimary ?? '',
      color_secundario: g.colorSecondary ?? '',
      estampado: PATTERNS.find((p) => p.id === g.pattern)?.es ?? '',
      corte: g.silhouette ?? '',
      largo: g.length ?? '',
      formalidad: g.formality ?? '',
      ocasiones: g.occasions.join(', '),
      precio: g.price ?? '',
      moneda: g.currency ?? '',
      fecha_compra: g.purchaseDate ?? '',
      tienda: g.store ?? '',
      talla: g.size ?? '',
      estado: STATUSES[g.status],
      archivada: g.archived ? 'sí' : 'no',
      puestas: w.n,
      ultima_puesta: w.last ?? '',
      coste_por_uso: g.price != null && w.n > 0 ? Math.round((g.price / w.n) * 100) / 100 : '',
      notas: g.notes ?? '',
    };
  });
}

export function wearRows(logs: WearLog[], garments: Garment[]) {
  const names = new Map(garments.map((g) => [g.id, g.name]));
  return [...logs].sort((a, b) => a.date.localeCompare(b.date)).map((l) => ({
    fecha: l.date,
    prendas: l.garmentIds.map((id) => names.get(id) ?? id).join(' + '),
    ids_prendas: l.garmentIds.join(';'),
    ocasion: l.occasion ?? '',
    valoracion: l.rating ?? '',
    comentario: l.comment ?? '',
  }));
}

/* ---------- Exportar ---------- */

const f32ToB64 = (v: Float32Array) => {
  const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64ToF32 = (b: string) => {
  const bin = atob(b);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
};

export interface ExportOptions { photos: boolean; onProgress?: (msg: string) => void }

/** Genera el ZIP de copia de seguridad: datos.json + CSV + Excel + fotos. */
export async function buildBackupZip(opts: ExportOptions): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  opts.onProgress?.('Leyendo datos…');
  const [garments, wearLogs, settings, embeddings, queue] = await Promise.all([
    db.garments.toArray(), db.wearLogs.toArray(), db.settings.toArray(), db.embeddings.toArray(), db.queue.toArray(),
  ]);
  const images = opts.photos ? await db.images.toArray() : [];
  const imageMeta = images.map(({ blob, ...m }) => ({ ...m, type: blob.type, file: `fotos/${m.id}.${extFor(blob.type)}` }));

  const data = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    includesPhotos: opts.photos,
    tables: {
      garments, wearLogs, settings, queue: opts.photos ? queue : [],
      embeddings: embeddings.map((e) => ({ ...e, vector: f32ToB64(e.vector) })),
      images: imageMeta,
    },
  };
  zip.file('datos.json', JSON.stringify(data, null, 1));
  zip.file('csv/prendas.csv', toCsv(garmentRows(garments, wearLogs)));
  zip.file('csv/registro_uso.csv', toCsv(wearRows(wearLogs, garments)));

  opts.onProgress?.('Creando Excel…');
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(garmentRows(garments, wearLogs)), 'Prendas');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(wearRows(wearLogs, garments)), 'Registro de uso');
  zip.file('armario.xlsx', XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));

  for (let i = 0; i < images.length; i++) {
    if (i % 20 === 0) opts.onProgress?.(`Añadiendo fotos ${i}/${images.length}…`);
    zip.file(imageMeta[i].file, images[i].blob);
  }
  opts.onProgress?.('Comprimiendo…');
  // Las fotos ya están comprimidas: STORE es mucho más rápido y apenas pesa más
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  return { blob, filename: `armario-${isoDate()}${opts.photos ? '' : '-sin-fotos'}.zip` };
}

/** Comparte el ZIP (iOS: "Guardar en Archivos") o lo descarga. */
export async function shareOrDownload(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: 'application/zip' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      await setSetting('lastBackupAt', Date.now());
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  await setSetting('lastBackupAt', Date.now());
  return 'downloaded';
}

/* ---------- Importar ---------- */

export interface ImportSummary { garments: number; wearLogs: number; images: number }

/** Lee y valida el ZIP sin tocar la base de datos. */
export async function readBackupZip(file: Blob) {
  const zip = await JSZip.loadAsync(file);
  const json = zip.file('datos.json');
  if (!json) throw new Error('El archivo no es una copia de Armario (falta datos.json)');
  const data = JSON.parse(await json.async('string'));
  if (data.format !== BACKUP_FORMAT) throw new Error('Formato de copia desconocido');
  if (data.version > BACKUP_VERSION) throw new Error('Esta copia es de una versión más nueva de la app. Actualiza la app primero.');
  const summary: ImportSummary = {
    garments: data.tables.garments.length,
    wearLogs: data.tables.wearLogs.length,
    images: data.tables.images.length,
  };
  return { zip, data, summary };
}

/** Sustituye TODOS los datos por los de la copia. */
export async function restoreBackup(file: Blob, onProgress?: (msg: string) => void): Promise<ImportSummary> {
  const { zip, data, summary } = await readBackupZip(file);
  const t = data.tables;
  onProgress?.('Leyendo fotos…');
  const images: StoredImage[] = [];
  for (const m of t.images as (Omit<StoredImage, 'blob'> & { type: string; file: string })[]) {
    const entry = zip.file(m.file);
    if (!entry) continue;
    const buf = await entry.async('arraybuffer');
    const { type, file: _f, ...rest } = m;
    images.push({ ...rest, blob: new Blob([buf], { type }) });
  }
  onProgress?.('Guardando…');
  await db.transaction('rw', [db.garments, db.images, db.embeddings, db.wearLogs, db.queue, db.settings], async () => {
    await Promise.all([db.garments.clear(), db.wearLogs.clear(), db.embeddings.clear(), db.queue.clear(), db.settings.clear()]);
    // Sin fotos en la copia: se conservan las que ya hay en el dispositivo
    if (data.includesPhotos) await db.images.clear();
    await db.garments.bulkPut(t.garments);
    await db.wearLogs.bulkPut(t.wearLogs);
    await db.settings.bulkPut(t.settings);
    await db.queue.bulkPut(t.queue ?? []);
    await db.embeddings.bulkPut(t.embeddings.map((e: { vector: string }) => ({ ...e, vector: b64ToF32(e.vector) })));
    if (images.length) await db.images.bulkPut(images);
  });
  return summary;
}
