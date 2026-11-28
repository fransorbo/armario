import labels from '../ai/labels.json';
import { subById, PATTERNS } from './taxonomy';
import type { AiSuggestion, Garment } from '../db/db';

/** Vectores de texto precalculados en el Mac (scripts/build-label-embeddings.mjs). */
function decode(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

const SUB_VECS = Object.entries(labels.subcategory as Record<string, string>).map(([id, b]) => ({ id, v: decode(b) }));
const PAT_VECS = Object.entries(labels.pattern as Record<string, string>).map(([id, b]) => ({ id, v: decode(b) }));
export const EMBEDDING_MODEL = labels.model as string;

export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na * nb) || 1);
}

/** Igual que el ejemplo oficial del modelo: softmax de 100 × coseno. */
function rank(img: Float32Array, vecs: { id: string; v: Float32Array }[]) {
  const scores = vecs.map(({ id, v }) => ({ id, s: 100 * cosine(img, v) }));
  const max = Math.max(...scores.map((x) => x.s));
  const exps = scores.map((x) => ({ id: x.id, e: Math.exp(x.s - max) }));
  const sum = exps.reduce((a, x) => a + x.e, 0);
  return exps.map((x) => ({ id: x.id, p: x.e / sum })).sort((a, b) => b.p - a.p);
}

export interface Classification {
  subcategory: { id: string; p: number }[];
  pattern: { id: string; p: number }[];
}

export function classify(img: Float32Array): Classification {
  return { subcategory: rank(img, SUB_VECS).slice(0, 3), pattern: rank(img, PAT_VECS).slice(0, 3) };
}

/** Convierte la clasificación en campos sugeridos de la prenda (con valores por defecto por tipo). */
export function suggestionsToDraft(c: Classification): { draft: Partial<Garment>; ai: Record<string, AiSuggestion> } {
  const top = c.subcategory[0];
  const sub = subById(top?.id);
  const pat = c.pattern[0];
  const draft: Partial<Garment> = {};
  const ai: Record<string, AiSuggestion> = {};
  if (sub) {
    draft.subcategory = sub.id;
    draft.category = sub.category;
    draft.seasons = [...sub.seasons];
    draft.tempMin = sub.tempMin;
    draft.tempMax = sub.tempMax;
    draft.formality = sub.formality;
    draft.volumeL = sub.volumeL;
    draft.name = sub.es;
    ai.subcategory = { value: sub.id, confidence: round(top.p) };
  }
  // Si la IA duda con el estampado, mejor no proponer nada
  if (pat && pat.p >= 0.5 && PATTERNS.some((p) => p.id === pat.id)) {
    draft.pattern = pat.id;
    ai.pattern = { value: pat.id, confidence: round(pat.p) };
  }
  return { draft, ai };
}

const round = (x: number) => Math.round(x * 100) / 100;
