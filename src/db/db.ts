import Dexie, { type EntityTable } from 'dexie';

/* ---------- Tipos ---------- */

export type Category = 'top' | 'bottom' | 'outerwear' | 'dress' | 'shoes' | 'accessory';
export type Season = 'primavera' | 'verano' | 'otono' | 'invierno';
export type GarmentStatus =
  | 'disponible' | 'lavado' | 'tintoreria' | 'arreglo' | 'guardada' | 'vendida' | 'donada';

export interface Material { name: string; pct?: number }
export interface ColorInfo { hex: string; name: string; share: number }

/** Lo que sugirió la IA, para comparar con lo que confirmaste. */
export interface AiSuggestion<T = unknown> { value: T; confidence: number; accepted?: boolean }

export interface Garment {
  id: string;
  name: string;
  category: Category;
  subcategory?: string;
  brand?: string;
  materials: Material[];
  seasons: Season[];
  tempMin?: number;
  tempMax?: number;
  waterproof?: boolean;
  colorPrimary?: string;   // nombre de color (es)
  colorSecondary?: string;
  colors?: ColorInfo[];    // paleta detectada
  pattern?: string;
  silhouette?: string;
  length?: string;
  formality?: number;      // 1–5
  occasions: string[];
  price?: number;
  currency?: string;
  purchaseDate?: string;   // YYYY-MM-DD
  store?: string;
  url?: string;
  size?: string;
  measures?: Record<string, number>;
  volumeL?: number;
  weightG?: number;
  status: GarmentStatus;
  statusSince?: string;
  imageIds: { original?: string; cutout?: string; thumb?: string };
  ai?: Record<string, AiSuggestion>;
  notes?: string;
  /** 0/1 para poder indexar (IndexedDB no indexa booleanos) */
  archived: 0 | 1;
  createdAt: number;
  updatedAt: number;
}

export type ImageKind = 'original' | 'cutout' | 'thumb';
export interface StoredImage {
  id: string;
  ownerType: 'garment' | 'queue';
  ownerId: string;
  kind: ImageKind;
  blob: Blob;
  width: number;
  height: number;
}

export interface Embedding {
  id: string;            // = garmentId
  ownerId: string;
  ownerType: 'garment';
  model: string;
  vector: Float32Array;
}

export interface WearLog {
  id: string;
  date: string;          // YYYY-MM-DD, único
  garmentIds: string[];
  outfitId?: string;
  occasion?: string;
  rating?: number;       // 1–5
  comment?: string;
  createdAt: number;
  updatedAt: number;
}

/** Cola de alta en lote: fotos procesándose o pendientes de revisar. */
export interface QueueItem {
  id: string;
  createdAt: number;
  state: 'pendiente' | 'procesando' | 'listo' | 'error';
  error?: string;
  originalId: string;
  cutoutId?: string;
  thumbId?: string;
  draft?: Partial<Garment>;
  /** Origen: foto propia o ficha de una tienda (los datos de la tienda mandan sobre la IA). */
  source?: 'foto' | 'enlace';
  productDraft?: Partial<Garment>;
}

export interface Setting { key: string; value: unknown }

/* ---------- Base de datos ---------- */

export class ArmarioDB extends Dexie {
  garments!: EntityTable<Garment, 'id'>;
  images!: EntityTable<StoredImage, 'id'>;
  embeddings!: EntityTable<Embedding, 'id'>;
  wearLogs!: EntityTable<WearLog, 'id'>;
  queue!: EntityTable<QueueItem, 'id'>;
  settings!: EntityTable<Setting, 'key'>;

  constructor(name = 'armario') {
    super(name);
    // Fase 1. Las tablas de fases siguientes se añadirán con db.version(2+).
    this.version(1).stores({
      garments: 'id, category, subcategory, status, *seasons, *occasions, colorPrimary, brand, purchaseDate, archived, updatedAt',
      images: 'id, ownerId, [ownerType+ownerId], kind',
      embeddings: 'id, ownerId, model',
      wearLogs: 'id, &date, *garmentIds, updatedAt',
      queue: 'id, state, createdAt',
      settings: 'key',
    });
  }
}

export const db = new ArmarioDB();

export const TABLES = ['garments', 'images', 'embeddings', 'wearLogs', 'queue', 'settings'] as const;

/* ---------- Ajustes ---------- */

export interface Settings {
  currency: string;
  backupReminderDays: number;
  lastBackupAt?: number;
  aiBgRemoval: boolean;
  aiTagging: boolean;
  persistAsked?: boolean;
  /** URL del Worker de Cloudflare que lee páginas de tiendas. */
  linkProxyUrl?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  currency: 'EUR',
  backupReminderDays: 7,
  aiBgRemoval: true,
  aiTagging: true,
};

export async function getSettings(d: ArmarioDB = db): Promise<Settings> {
  const rows = await d.settings.toArray();
  const s: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s as unknown as Settings;
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K], d: ArmarioDB = db) {
  await d.settings.put({ key, value });
}
