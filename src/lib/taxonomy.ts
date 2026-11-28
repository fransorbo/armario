import tax from '../ai/taxonomy.json';
import type { Category, GarmentStatus, Season } from '../db/db';

export interface Subcategory {
  id: string; es: string; en: string; category: Category;
  seasons: Season[]; tempMin: number; tempMax: number; formality: number; volumeL: number;
}

export const CATEGORIES = tax.categories as Record<Category, string>;
export const CATEGORY_ORDER: Category[] = ['top', 'bottom', 'outerwear', 'dress', 'shoes', 'accessory'];
export const SUBCATEGORIES = tax.subcategories as Subcategory[];
export const PATTERNS = tax.patterns as { id: string; es: string }[];

export const subById = (id?: string) => SUBCATEGORIES.find((s) => s.id === id);
export const patternName = (id?: string) => PATTERNS.find((p) => p.id === id)?.es ?? id ?? '';

export const SEASONS: Record<Season, string> = {
  primavera: 'Primavera', verano: 'Verano', otono: 'Otoño', invierno: 'Invierno',
};

export const STATUSES: Record<GarmentStatus, string> = {
  disponible: 'Disponible',
  lavado: 'En lavado',
  tintoreria: 'En tintorería',
  arreglo: 'En arreglo',
  guardada: 'Guardada por temporada',
  vendida: 'Vendida',
  donada: 'Donada',
};

export const OCCASIONS = ['diario', 'oficina', 'formal', 'evento', 'noche', 'deporte', 'viaje', 'casa'];

export const SILHOUETTES = ['ajustado', 'slim', 'regular', 'recto', 'holgado', 'oversize', 'entallado', 'acampanado', 'cropped'];

export const LENGTHS = ['corto', 'a la cadera', 'medio', 'largo', 'midi', 'maxi', 'tobillero'];

export const MATERIALS = [
  'algodón', 'algodón orgánico', 'lana', 'lana merino', 'cachemir', 'mohair', 'alpaca', 'lino', 'seda',
  'poliéster', 'poliéster reciclado', 'nailon', 'elastano', 'viscosa', 'lyocell', 'modal', 'acrílico',
  'cuero', 'ante', 'plumón', 'pluma', 'denim',
];

export const FORMALITY = ['', 'Muy informal', 'Informal', 'Smart casual', 'Formal', 'Muy formal'];
