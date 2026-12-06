import type { Draft, Project } from '../types';

const DB_NAME = 'parcelario';
const DB_VERSION = 2;

export type InboxFile = {
  id: string;
  name: string;
  mime: string;
  blob: Blob;
  createdAt: number;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('parcels')) {
        db.createObjectStore('parcels', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('inbox')) {
        db.createObjectStore('inbox', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveParcel(draft: Draft): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('parcels', 'readwrite');
  tx.objectStore('parcels').put(draft);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

export async function listParcels(): Promise<Draft[]> {
  const db = await openDb();
  const tx = db.transaction('parcels', 'readonly');
  const all = await requestToPromise(tx.objectStore('parcels').getAll() as IDBRequest<Draft[]>);
  db.close();
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(project: Project): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('projects', 'readwrite');
  tx.objectStore('projects').put(project);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

export async function listProjects(): Promise<Project[]> {
  const db = await openDb();
  const tx = db.transaction('projects', 'readonly');
  const all = await requestToPromise(tx.objectStore('projects').getAll() as IDBRequest<Project[]>);
  db.close();
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('projects', 'readwrite');
  tx.objectStore('projects').delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function deleteParcel(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('parcels', 'readwrite');
  tx.objectStore('parcels').delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function putInboxFile(file: File): Promise<void> {
  const db = await openDb();
  const record: InboxFile = {
    id: `${Date.now()}-${file.name}`,
    name: file.name || 'archivo',
    mime: file.type || guessMime(file.name),
    blob: file,
    createdAt: Date.now(),
  };
  const tx = db.transaction('inbox', 'readwrite');
  tx.objectStore('inbox').put(record);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function drainInbox(): Promise<InboxFile[]> {
  const db = await openDb();
  const tx = db.transaction('inbox', 'readwrite');
  const store = tx.objectStore('inbox');
  const all = await requestToPromise(store.getAll() as IDBRequest<InboxFile[]>);
  store.clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export function guessMime(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  return 'image/jpeg';
}

export function isPdfFile(file: { name: string; type: string }): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}
