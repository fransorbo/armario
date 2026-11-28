import { setSetting, getSettings } from '../db/db';

export interface StorageInfo { persisted: boolean | null; usage?: number; quota?: number }

export async function storageInfo(): Promise<StorageInfo> {
  const s = navigator.storage;
  if (!s) return { persisted: null };
  const [persisted, est] = await Promise.all([
    s.persisted ? s.persisted() : Promise.resolve(null),
    s.estimate ? s.estimate() : Promise.resolve({} as StorageEstimate),
  ]);
  return { persisted, usage: est.usage, quota: est.quota };
}

/** Pide a Safari que no borre los datos. WebKit lo concede sobre todo a apps instaladas. */
export async function requestPersistence(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  const ok = await navigator.storage.persist();
  await setSetting('persistAsked', true);
  return ok;
}

export async function askPersistenceOnce() {
  const s = await getSettings();
  if (!s.persistAsked) await requestPersistence().catch(() => null);
}
