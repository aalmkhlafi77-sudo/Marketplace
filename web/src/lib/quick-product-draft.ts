export type QuickDraft = {
  requestId: string; step: number; title: string; categoryId: string; price: string; description: string;
  unitId: string; stock: string; main: File | null; gallery: File[]; attempted: boolean;
};
export function newQuickDraft(): QuickDraft {
  return { requestId: crypto.randomUUID(), step: 0, title: '', categoryId: '', price: '', description: '', unitId: '', stock: '0', main: null, gallery: [], attempted: false };
}
async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('marketplace-quick-product', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('تعذر فتح مساحة المسودات على هذا الجهاز.'));
  });
}
export async function quickDraftStorage(userId: string, action: 'read' | 'write' | 'delete', draft?: QuickDraft): Promise<QuickDraft | undefined> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('drafts', action === 'read' ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('drafts');
      const request = action === 'read' ? store.get(userId) : action === 'write' ? store.put(draft, userId) : store.delete(userId);
      transaction.oncomplete = () => resolve(action === 'read' ? request.result as QuickDraft | undefined : undefined);
      transaction.onerror = transaction.onabort = () => reject(new Error('تعذر حفظ المسودة؛ تحقق من مساحة التخزين والسماح بالتخزين المحلي.'));
    });
  } finally { db.close(); }
}
