/**
 * IndexedDB storage layer for CN QuickShare PDF binaries.
 * Stores actual PDF ArrayBuffers in IndexedDB (never in chrome.storage.local).
 */

const DB_NAME = 'CNQuickShareDB';
const DB_VERSION = 1;
const STORE_PDFS = 'pdfs';

let dbPromise = null;

function openDatabase() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_PDFS)) {
        const store = db.createObjectStore(STORE_PDFS, { keyPath: 'storageKey' });
        store.createIndex('resourceId', 'resourceId', { unique: false });
        store.createIndex('filename', 'filename', { unique: false });
      }
    };

    request.onsuccess = (event) => {
      const db = event.target.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB.'));
    };
  });

  return dbPromise;
}

/**
 * Validate that an ArrayBuffer is non-empty and starts with a valid PDF signature (%PDF-).
 */
export function validatePdfBytes(arrayBuffer) {
  if (!(arrayBuffer instanceof ArrayBuffer) || arrayBuffer.byteLength === 0) {
    return { valid: false, reason: 'File is empty or unreadable.' };
  }

  // PDF spec allows %PDF- within the first 1024 bytes
  const headerLen = Math.min(arrayBuffer.byteLength, 1024);
  const bytes = new Uint8Array(arrayBuffer, 0, headerLen);
  let headerStr = '';
  for (let i = 0; i < bytes.length; i++) {
    headerStr += String.fromCharCode(bytes[i]);
  }

  if (!headerStr.includes('%PDF-')) {
    return { valid: false, reason: 'File does not have a valid %PDF- header.' };
  }

  return { valid: true };
}

export async function putPdfRecord(record) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    const req = store.put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error || new Error('Failed to store PDF in IndexedDB.'));
  });
}

export async function getPdfRecord(storageKey) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readonly');
    const store = tx.objectStore(STORE_PDFS);
    const req = store.get(storageKey);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error || new Error('Failed to read PDF from IndexedDB.'));
  });
}

export async function getAllPdfRecords() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readonly');
    const store = tx.objectStore(STORE_PDFS);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error || new Error('Failed to list PDFs from IndexedDB.'));
  });
}

export async function getAllPdfMetadata() {
  const records = await getAllPdfRecords();
  return records.map(({ storageKey, resourceId, filename, size, mimeType, uploadedAt }) => ({
    storageKey,
    resourceId: resourceId || null,
    filename,
    size,
    mimeType: mimeType || 'application/pdf',
    uploadedAt,
  }));
}

export async function deletePdfRecord(storageKey) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    const req = store.delete(storageKey);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error || new Error('Failed to delete PDF from IndexedDB.'));
  });
}

export async function clearAllPdfs() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PDFS, 'readwrite');
    const store = tx.objectStore(STORE_PDFS);
    const req = store.clear();
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error || new Error('Failed to clear IndexedDB PDFs.'));
  });
}

/**
 * Convert ArrayBuffer to Base64 string safely (chunked to avoid call stack limits).
 */
export function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000; // 32KB
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

/**
 * Convert Base64 string back to ArrayBuffer.
 */
export function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
