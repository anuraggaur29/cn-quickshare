import { arrayBufferToBase64, getPdfRecord, validatePdfBytes } from '../core/database.js';
import { ORDERED_PACKAGE_IDS, PACKAGE_MANIFESTS } from '../core/package-config.js';
import { validatePackageForSend } from '../core/package-validator.js';
import {
  appendSendingHistory,
  getChatTags,
  getCustomPackages,
  getLibrarySnapshot,
  getSendingHistory,
  getSettings,
  setChatTag,
} from '../core/resource-manager.js';

chrome.runtime.onInstalled.addListener(async () => {
  try {
    await getSettings();
  } catch (err) {
    console.error('[CN QuickShare] Initialization error:', err);
  }
});

async function getPackagesReadiness() {
  const snapshot = await getLibrarySnapshot();
  const presentSet = new Set([
    ...snapshot.slots.filter((s) => s.present).map((s) => s.id),
    ...snapshot.unassigned.map((u) => u.storageKey),
  ]);

  const packages = {};
  for (const pkgId of ORDERED_PACKAGE_IDS) {
    const manifest = PACKAGE_MANIFESTS[pkgId];
    const missingIds = manifest.resourceIds.filter((rid) => !presentSet.has(rid));
    packages[pkgId] = {
      id: manifest.id,
      name: manifest.name,
      buttonLabel: manifest.buttonLabel,
      total: manifest.resourceIds.length,
      readyCount: manifest.resourceIds.length - missingIds.length,
      missingIds,
      ready: missingIds.length === 0,
    };
  }

  const customList = await getCustomPackages();
  const customPackages = customList.map((pkg) => {
    const missingIds = pkg.resourceIds.filter((rid) => !presentSet.has(rid));
    return {
      id: pkg.id,
      name: pkg.name,
      buttonLabel: pkg.buttonLabel || pkg.name,
      total: pkg.resourceIds.length,
      readyCount: pkg.resourceIds.length - missingIds.length,
      missingIds,
      ready: missingIds.length === 0,
      isCustom: true,
    };
  });

  return { packages, customPackages, snapshot };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  // Only accept messages from our own extension or WhatsApp Web content script
  const isWhatsAppTab = sender?.tab?.url?.startsWith('https://web.whatsapp.com/');
  const isExtensionOrigin = sender?.id === chrome.runtime.id;
  if (!isExtensionOrigin && !isWhatsAppTab) {
    return false;
  }

  const handleAsync = async () => {
    switch (message.type) {
      case 'CNQS_GET_READINESS': {
        const data = await getPackagesReadiness();
        return { ok: true, ...data };
      }

      case 'CNQS_VALIDATE_PACKAGE': {
        const result = await validatePackageForSend(message.packageId);
        return { ok: result.valid, validation: result };
      }

      case 'CNQS_GET_PDF_FILE': {
        const { resourceId } = message;
        if (!resourceId) {
          return { ok: false, error: 'Missing resourceId.' };
        }
        const record = await getPdfRecord(resourceId);
        if (!record) {
          return { ok: false, error: `PDF not found in library for ${resourceId}.` };
        }
        const check = validatePdfBytes(record.data);
        if (!check.valid) {
          return { ok: false, error: `${record.filename}: ${check.reason}` };
        }
        const dataBase64 = arrayBufferToBase64(record.data);
        return {
          ok: true,
          resourceId: record.resourceId,
          filename: record.filename,
          size: record.size,
          mimeType: record.mimeType || 'application/pdf',
          dataBase64,
        };
      }

      case 'CNQS_RECORD_HISTORY': {
        if (!message.entry) {
          return { ok: false, error: 'Missing history entry.' };
        }
        const history = await appendSendingHistory(message.entry);
        return { ok: true, history };
      }

      case 'CNQS_GET_HISTORY': {
        const history = await getSendingHistory();
        return { ok: true, history };
      }

      case 'CNQS_GET_SETTINGS': {
        const settings = await getSettings();
        return { ok: true, settings };
      }

      case 'CNQS_OPEN_DASHBOARD': {
        await chrome.runtime.openOptionsPage();
        return { ok: true };
      }

      case 'CNQS_GET_CHAT_TAGS': {
        const tags = await getChatTags();
        return { ok: true, tags };
      }

      case 'CNQS_SET_CHAT_TAG': {
        const tags = await setChatTag(message.chatKey, message.tag || null);
        return { ok: true, tags };
      }

      default:
        return { ok: false, error: `Unknown message type: ${message.type}` };
    }
  };

  handleAsync()
    .then((res) => sendResponse(res))
    .catch((err) => {
      console.error('[CN QuickShare] SW message error:', message.type, err);
      sendResponse({ ok: false, error: err?.message || 'Internal service worker error' });
    });

  return true; // Keep message channel open for async response
});
