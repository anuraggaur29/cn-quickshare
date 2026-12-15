import {
  ALL_RESOURCE_IDS,
  PACKAGE_MANIFESTS,
  RESOURCE_DEFINITIONS,
  matchFilenameToResource,
} from './package-config.js';
import {
  arrayBufferToBase64,
  base64ToArrayBuffer,
  deletePdfRecord,
  getAllPdfMetadata,
  getAllPdfRecords,
  getPdfRecord,
  putPdfRecord,
  validatePdfBytes,
} from './database.js';

const STORAGE_KEYS = {
  HISTORY: 'cnqs_sending_history',
  SETTINGS: 'cnqs_settings',
  CUSTOM_PACKAGES: 'cnqs_custom_packages',
  CHAT_TAGS: 'cnqs_chat_tags',
};

let memoryCustomPackages = [];
let memoryChatTags = {};

const MAX_HISTORY_ENTRIES = 100;

function hasChromeStorage() {
  return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
}

export async function getSettings() {
  const defaults = {
    stepDelayMs: 650,
    confirmTimeoutMs: 15000,
    showFloatingButtons: true,
    counselorName: 'Anurag',
    counselorRole: 'Senior Program Consultant',
    learnerNameMode: 'first',
    introTemplate:
      'Hi {{learner_name}}\n{{my_name}} this side from Coding Ninjas\n{{role}}\nSharing the program details below:',
  };
  if (!hasChromeStorage()) return defaults;
  const res = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return { ...defaults, ...(res[STORAGE_KEYS.SETTINGS] || {}) };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const next = { ...current, ...partial };
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
  }
  return next;
}

export async function getSendingHistory() {
  if (!hasChromeStorage()) return [];
  const res = await chrome.storage.local.get(STORAGE_KEYS.HISTORY);
  return Array.isArray(res[STORAGE_KEYS.HISTORY]) ? res[STORAGE_KEYS.HISTORY] : [];
}

export async function appendSendingHistory(entry) {
  const history = await getSendingHistory();
  const next = [entry, ...history].slice(0, MAX_HISTORY_ENTRIES);
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: next });
  }
  return next;
}

export async function clearSendingHistory() {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: [] });
  }
  return [];
}

export async function getCustomPackages() {
  if (!hasChromeStorage()) return memoryCustomPackages;
  const res = await chrome.storage.local.get(STORAGE_KEYS.CUSTOM_PACKAGES);
  return Array.isArray(res[STORAGE_KEYS.CUSTOM_PACKAGES]) ? res[STORAGE_KEYS.CUSTOM_PACKAGES] : [];
}

export async function saveCustomPackage({ id, name, resourceIds }) {
  const cleanName = (name || '').trim();
  if (!cleanName) throw new Error('Package name is required.');
  if (!Array.isArray(resourceIds) || resourceIds.length === 0) {
    throw new Error('Select at least one PDF for the custom package.');
  }

  const list = await getCustomPackages();
  const pkgId = id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const entry = {
    id: pkgId,
    name: cleanName,
    buttonLabel: cleanName,
    resourceIds: [...resourceIds],
    updatedAt: Date.now(),
  };

  const idx = list.findIndex((p) => p.id === pkgId);
  const next = idx >= 0 ? list.map((p, i) => (i === idx ? entry : p)) : [...list, entry];

  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.CUSTOM_PACKAGES]: next });
  } else {
    memoryCustomPackages = next;
  }
  return entry;
}

export async function deleteCustomPackage(id) {
  const list = await getCustomPackages();
  const next = list.filter((p) => p.id !== id);
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.CUSTOM_PACKAGES]: next });
  } else {
    memoryCustomPackages = next;
  }
  return next;
}

export async function getChatTags() {
  if (!hasChromeStorage()) return memoryChatTags;
  const res = await chrome.storage.local.get(STORAGE_KEYS.CHAT_TAGS);
  return res[STORAGE_KEYS.CHAT_TAGS] && typeof res[STORAGE_KEYS.CHAT_TAGS] === 'object'
    ? res[STORAGE_KEYS.CHAT_TAGS]
    : {};
}

export async function setChatTag(chatKey, tag) {
  if (!chatKey) return {};
  const tags = await getChatTags();
  const next = { ...tags };
  if (!tag) {
    delete next[chatKey];
  } else {
    next[chatKey] = tag;
  }
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEYS.CHAT_TAGS]: next });
  } else {
    memoryChatTags = next;
  }
  return next;
}

/**
 * Upload or replace a PDF for a specific canonical resource slot.
 * Preserves original filename and never alters package sequence.
 */
export async function uploadForResourceSlot(resourceId, file) {
  if (!RESOURCE_DEFINITIONS[resourceId]) {
    throw new Error(`Unknown resource ID: ${resourceId}`);
  }
  const buffer = await file.arrayBuffer();
  const check = validatePdfBytes(buffer);
  if (!check.valid) {
    throw new Error(`${file.name}: ${check.reason}`);
  }

  const record = {
    storageKey: resourceId,
    resourceId,
    filename: file.name,
    size: buffer.byteLength,
    mimeType: 'application/pdf',
    uploadedAt: Date.now(),
    data: buffer,
  };

  await putPdfRecord(record);
  return {
    storageKey: record.storageKey,
    resourceId: record.resourceId,
    filename: record.filename,
    size: record.size,
    uploadedAt: record.uploadedAt,
  };
}

/**
 * Store an unassigned PDF in IndexedDB (never sent automatically).
 */
export async function uploadUnassignedPdf(file) {
  const buffer = await file.arrayBuffer();
  const check = validatePdfBytes(buffer);
  if (!check.valid) {
    throw new Error(`${file.name}: ${check.reason}`);
  }

  const storageKey = `unassigned_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const record = {
    storageKey,
    resourceId: null,
    filename: file.name,
    size: buffer.byteLength,
    mimeType: 'application/pdf',
    uploadedAt: Date.now(),
    data: buffer,
  };

  await putPdfRecord(record);
  return {
    storageKey: record.storageKey,
    resourceId: null,
    filename: record.filename,
    size: record.size,
    uploadedAt: record.uploadedAt,
  };
}

/**
 * Assign an existing unassigned PDF (by storageKey) to a canonical resource slot.
 */
export async function assignPdfToSlot(storageKey, targetResourceId) {
  if (!RESOURCE_DEFINITIONS[targetResourceId]) {
    throw new Error(`Unknown resource ID: ${targetResourceId}`);
  }
  const existing = await getPdfRecord(storageKey);
  if (!existing) {
    throw new Error('Source PDF record not found.');
  }

  const updated = {
    ...existing,
    storageKey: targetResourceId,
    resourceId: targetResourceId,
  };
  await putPdfRecord(updated);
  if (storageKey !== targetResourceId) {
    await deletePdfRecord(storageKey);
  }
  return {
    storageKey: updated.storageKey,
    resourceId: updated.resourceId,
    filename: updated.filename,
    size: updated.size,
    uploadedAt: updated.uploadedAt,
  };
}

/**
 * Analyze a batch of files for filename matching and conflict detection.
 * Does NOT silently pick one when multiple files match the same resource.
 */
export async function analyzeBulkUpload(files) {
  const existingMeta = await getAllPdfMetadata();
  const existingByResource = new Map();
  for (const item of existingMeta) {
    if (item.resourceId) {
      existingByResource.set(item.resourceId, item);
    }
  }

  const validFiles = [];
  const invalidFiles = [];

  for (const file of files) {
    try {
      const buf = await file.arrayBuffer();
      const check = validatePdfBytes(buf);
      if (!check.valid) {
        invalidFiles.push({ file, filename: file.name, reason: check.reason });
      } else {
        validFiles.push({ file, buffer: buf });
      }
    } catch (err) {
      invalidFiles.push({ file, filename: file.name, reason: err.message || 'Read failure' });
    }
  }

  // Match filenames
  const matchesByResource = new Map();
  const ambiguousFiles = [];
  const unrecognizedFiles = [];

  for (const item of validFiles) {
    const match = matchFilenameToResource(item.file.name);
    if (match.status === 'matched') {
      const rid = match.resourceIds[0];
      if (!matchesByResource.has(rid)) {
        matchesByResource.set(rid, []);
      }
      matchesByResource.get(rid).push(item);
    } else if (match.status === 'ambiguous') {
      ambiguousFiles.push({
        file: item.file,
        buffer: item.buffer,
        candidateResourceIds: match.resourceIds,
      });
    } else {
      unrecognizedFiles.push(item);
    }
  }

  const readyToAssign = [];
  const duplicateConflicts = []; // Multiple uploaded files match the same resourceId
  const existingConflicts = []; // One uploaded file matches a slot that already has a PDF

  for (const [resourceId, items] of matchesByResource.entries()) {
    if (items.length > 1) {
      duplicateConflicts.push({
        resourceId,
        label: RESOURCE_DEFINITIONS[resourceId].label,
        files: items.map((x) => x.file),
      });
    } else {
      const item = items[0];
      const existing = existingByResource.get(resourceId);
      if (existing) {
        existingConflicts.push({
          resourceId,
          label: RESOURCE_DEFINITIONS[resourceId].label,
          existingFilename: existing.filename,
          newFile: item.file,
          buffer: item.buffer,
        });
      } else {
        readyToAssign.push({
          resourceId,
          file: item.file,
          buffer: item.buffer,
        });
      }
    }
  }

  return {
    readyToAssign,
    duplicateConflicts,
    existingConflicts,
    ambiguousFiles,
    unrecognizedFiles,
    invalidFiles,
  };
}

/**
 * Get full library state: all 15 canonical slots (filled or missing) + unassigned PDFs.
 */
export async function getLibrarySnapshot() {
  const metadata = await getAllPdfMetadata();
  const byResource = new Map();
  const unassigned = [];

  for (const item of metadata) {
    if (item.resourceId && RESOURCE_DEFINITIONS[item.resourceId]) {
      byResource.set(item.resourceId, item);
    } else {
      unassigned.push(item);
    }
  }

  const slots = ALL_RESOURCE_IDS.map((resourceId) => {
    const def = RESOURCE_DEFINITIONS[resourceId];
    const fileMeta = byResource.get(resourceId) || null;
    return {
      ...def,
      present: Boolean(fileMeta),
      file: fileMeta,
    };
  });

  return {
    slots,
    unassigned,
    totalSlots: ALL_RESOURCE_IDS.length,
    filledSlots: slots.filter((s) => s.present).length,
  };
}

/**
 * Export all PDFs and configuration as a portable JSON backup object.
 */
export async function exportBackup() {
  const records = await getAllPdfRecords();
  const history = await getSendingHistory();
  const settings = await getSettings();
  const customPackages = await getCustomPackages();

  const serializedPdfs = records.map((rec) => ({
    storageKey: rec.storageKey,
    resourceId: rec.resourceId || null,
    filename: rec.filename,
    size: rec.size,
    mimeType: rec.mimeType || 'application/pdf',
    uploadedAt: rec.uploadedAt,
    dataBase64: arrayBufferToBase64(rec.data),
  }));

  return {
    app: 'CN QuickShare',
    backupVersion: 1,
    exportedAt: new Date().toISOString(),
    packageManifests: PACKAGE_MANIFESTS,
    customPackages,
    settings,
    history,
    pdfs: serializedPdfs,
  };
}

/**
 * Validate a parsed backup JSON object before importing.
 */
export function validateBackupPayload(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, reason: 'Backup file is not a valid JSON object.' };
  }
  if (payload.app !== 'CN QuickShare' || payload.backupVersion !== 1) {
    return { valid: false, reason: 'Unsupported backup format or version.' };
  }
  if (!Array.isArray(payload.pdfs)) {
    return { valid: false, reason: 'Backup payload is missing the pdfs array.' };
  }

  for (const item of payload.pdfs) {
    if (!item.storageKey || !item.filename || typeof item.dataBase64 !== 'string') {
      return { valid: false, reason: `Invalid PDF entry in backup: ${item.filename || 'unknown'}` };
    }
    if (item.resourceId && !RESOURCE_DEFINITIONS[item.resourceId]) {
      return { valid: false, reason: `Unknown resource ID in backup: ${item.resourceId}` };
    }
    try {
      const buf = base64ToArrayBuffer(item.dataBase64);
      const pdfCheck = validatePdfBytes(buf);
      if (!pdfCheck.valid) {
        return { valid: false, reason: `${item.filename}: ${pdfCheck.reason}` };
      }
    } catch {
      return { valid: false, reason: `Corrupted Base64 data for ${item.filename}` };
    }
  }

  return { valid: true };
}

/**
 * Import a validated backup into IndexedDB.
 * Does not overwrite existing files unless overwriteExisting === true.
 */
export async function importBackup(payload, { overwriteExisting = false, restoreHistory = false } = {}) {
  const check = validateBackupPayload(payload);
  if (!check.valid) {
    throw new Error(check.reason);
  }

  const existingMeta = await getAllPdfMetadata();
  const existingKeys = new Set(existingMeta.map((m) => m.storageKey));

  let importedCount = 0;
  let skippedCount = 0;

  for (const item of payload.pdfs) {
    if (existingKeys.has(item.storageKey) && !overwriteExisting) {
      skippedCount++;
      continue;
    }

    const buffer = base64ToArrayBuffer(item.dataBase64);
    await putPdfRecord({
      storageKey: item.storageKey,
      resourceId: item.resourceId || null,
      filename: item.filename,
      size: buffer.byteLength,
      mimeType: 'application/pdf',
      uploadedAt: item.uploadedAt || Date.now(),
      data: buffer,
    });
    importedCount++;
  }

  if (payload.settings && typeof payload.settings === 'object') {
    await saveSettings(payload.settings);
  }

  if (Array.isArray(payload.customPackages)) {
    if (hasChromeStorage()) {
      await chrome.storage.local.set({ [STORAGE_KEYS.CUSTOM_PACKAGES]: payload.customPackages });
    } else {
      memoryCustomPackages = payload.customPackages;
    }
  }

  if (restoreHistory && Array.isArray(payload.history) && hasChromeStorage()) {
    await chrome.storage.local.set({
      [STORAGE_KEYS.HISTORY]: payload.history.slice(0, MAX_HISTORY_ENTRIES),
    });
  }

  return { importedCount, skippedCount };
}
