import { MAX_UPLOAD_BYTES } from './uploadLimits';
import { getUserName } from '../services/apiClient';

const DB_NAME = 'academia_draft_files_v1';
const STORE_NAME = 'files';
const MAX_PERSIST_BYTES = MAX_UPLOAD_BYTES; // safety cap = upload limit

interface StoredFileRecord {
  key: string;
  name: string;
  type: string;
  lastModified: number;
  buffer: ArrayBuffer;
}

function buildFileKey(key: string): string {
  const userScope = (getUserName() || 'anon').replace(/\s+/g, '_');
  return `${userScope}:${key}`;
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
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open draft file store'));
  });
}

export async function saveDraftFile(key: string, file: File): Promise<void> {
  if (file.size > MAX_PERSIST_BYTES) return;
  try {
    const buffer = await file.arrayBuffer();
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const record: StoredFileRecord = {
        key: buildFileKey(key),
        name: file.name,
        type: file.type,
        lastModified: file.lastModified,
        buffer,
      };
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors in private/restricted modes
  }
}

export async function loadDraftFile(key: string): Promise<File | null> {
  try {
    const db = await openDb();
    const record = await new Promise<StoredFileRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(buildFileKey(key));
      req.onsuccess = () => resolve(req.result as StoredFileRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record) return null;
    return new File([record.buffer], record.name, {
      type: record.type,
      lastModified: record.lastModified,
    });
  } catch {
    return null;
  }
}

export async function removeDraftFile(key: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(buildFileKey(key));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors
  }
}

export async function clearDraftFiles(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors
  }
}
