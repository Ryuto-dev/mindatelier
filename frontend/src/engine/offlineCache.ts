import type { MindMapDocument } from '../types/mindmap';

const DB_NAME = 'mindatelier-offline-v1';
const STORE_NAME = 'maps';

export interface CachedMapRecord {
  mapId: string;
  title: string;
  document: MindMapDocument;
  thumbnailSvg?: string;
  dirty: boolean;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'mapId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheMap(
  mapId: string,
  title: string,
  document: MindMapDocument,
  dirty: boolean,
  thumbnailSvg?: string
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        mapId,
        title,
        document,
        thumbnailSvg,
        dirty,
        updatedAt: Date.now(),
      } satisfies CachedMapRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export async function getCachedMap(mapId: string): Promise<CachedMapRecord | null> {
  try {
    const db = await openDb();
    const record = await new Promise<CachedMapRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(mapId);
      req.onsuccess = () => resolve((req.result as CachedMapRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

export async function getDirtyMaps(): Promise<CachedMapRecord[]> {
  try {
    const db = await openDb();
    const all = await new Promise<CachedMapRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as CachedMapRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return all.filter((r) => r.dirty);
  } catch {
    return [];
  }
}

export async function markMapClean(mapId: string): Promise<void> {
  const existing = await getCachedMap(mapId);
  if (existing && existing.dirty) {
    await cacheMap(existing.mapId, existing.title, existing.document, false, existing.thumbnailSvg);
  }
}
