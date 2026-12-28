import { parseProject, withoutUnusedImages, type Project } from './model';

const STORE = 'projects';
const KEY = 'current';

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('picture-card-maker', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSaved(): Promise<Project | null> {
  const db = await open();
  try {
    const data = await new Promise<unknown>((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return data ? parseProject(data) : null;
  } finally {
    db.close();
  }
}

export async function save(project: Project) {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(withoutUnusedImages(project), KEY);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/**
 * 自動保存するタブを1つに限る。ほかのタブが使用中ならonBusyを呼び、
 * そのタブが閉じられたらonAcquiredを呼ぶ。onAcquiredがfalseを返したら権利を手放す。
 */
export function acquireEditor(onAcquired: () => boolean, onBusy: () => void) {
  if (!navigator.locks) {
    onAcquired();
    return;
  }
  const hold = () => {
    if (!onAcquired()) return;
    return new Promise<void>(() => {}); // タブを閉じるまで保持する
  };
  void navigator.locks.request('picture-card-maker', { ifAvailable: true }, (lock) => {
    if (lock) return hold();
    onBusy();
    void navigator.locks.request('picture-card-maker', hold);
  });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

export function dateStamp() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}
