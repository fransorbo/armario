import { db, type WearLog } from '../db/db';
import { uid } from './util';

/** Guarda (o reemplaza) lo que llevaste un día. Un registro por fecha. */
export async function saveWearLog(date: string, garmentIds: string[], extra: Partial<Pick<WearLog, 'occasion' | 'rating' | 'comment'>> = {}) {
  const existing = await db.wearLogs.where('date').equals(date).first();
  const now = Date.now();
  if (!garmentIds.length) {
    if (existing) await db.wearLogs.delete(existing.id);
    return;
  }
  const log: WearLog = {
    id: existing?.id ?? uid(),
    date,
    garmentIds: [...new Set(garmentIds)],
    ...extra,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await db.wearLogs.put(log);
}

export interface WearStats { count: number; last?: string }

/** Nº de puestas y última fecha de cada prenda (para ordenar el selector y la ficha). */
export function wearStats(logs: WearLog[]): Map<string, WearStats> {
  const m = new Map<string, WearStats>();
  for (const l of logs) {
    for (const id of l.garmentIds) {
      const s = m.get(id) ?? { count: 0 };
      s.count++;
      if (!s.last || l.date > s.last) s.last = l.date;
      m.set(id, s);
    }
  }
  return m;
}
