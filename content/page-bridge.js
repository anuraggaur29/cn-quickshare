/**
 * Runs in the MAIN world of https://web.whatsapp.com/ so File/DataTransfer
 * and HTMLInputElement.prototype.click interception share WhatsApp Web's JS realm.
 * Only activates briefly when explicitly triggered by CN QuickShare.
 */
(function () {
  const ORIGINAL_INPUT_CLICK = HTMLInputElement.prototype.click;
  let armedTransfer = null;
  let armedTimer = null;
  let armedResolve = null;

  function disarm() {
    armedTransfer = null;
    if (armedTimer) {
      clearTimeout(armedTimer);
      armedTimer = null;
    }
    armedResolve = null;
  }

  // Temporary interceptor: only active while armedTransfer is set (max 3s)
  HTMLInputElement.prototype.click = function (...args) {
    if (armedTransfer && this.type === 'file') {
      const dt = armedTransfer;
      const resolve = armedResolve;
      disarm();
      try {
        this.files = dt.files;
        this.dispatchEvent(new Event('input', { bubbles: true }));
        this.dispatchEvent(new Event('change', { bubbles: true }));
        resolve?.({ ok: true, method: 'input_click_intercept' });
      } catch (err) {
        resolve?.({ ok: false, error: err?.message || 'Failed to assign file to input.' });
      }
      return; // Suppress native OS file picker dialog
    }
    return ORIGINAL_INPUT_CLICK.apply(this, args);
  };

  function base64ToUint8Array(base64) {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function findAttachButton() {
    const footer = document.querySelector('#main footer');
    if (!footer) return null;
    const selectors = [
      '[data-testid="attach-menu-plus"]',
      'button[aria-label*="Attach" i]',
      'button[title*="Attach" i]',
      'div[role="button"][aria-label*="Attach" i]',
      'span[data-icon="plus"]',
      'span[data-icon="attach-menu-plus"]',
      'span[data-icon="clip"]',
      'span[data-icon="plus-rounded"]',
    ];
    for (const sel of selectors) {
      const el = footer.querySelector(sel);
      if (el) {
        const btn = el.closest('button, [role="button"]') || el;
        if (isVisible(btn)) return btn;
      }
    }
    return null;
  }

  function findDocumentMenuItem() {
    const byTestId = document.querySelector('[data-testid="mi-attach-document"]');
    if (byTestId && isVisible(byTestId)) return byTestId;

    // Search visible menu items / list items / buttons with exact text "Document"
    const candidates = Array.from(
      document.querySelectorAll('li, [role="menuitem"], [role="button"], button')
    );
    for (const el of candidates) {
      if (!isVisible(el)) continue;
      const text = (el.textContent || '').trim();
      if (text === 'Document') {
        return el;
      }
    }
    return null;
  }

  function findExistingDocumentInput() {
    const inputs = Array.from(document.querySelectorAll('input[type="file"]'));
    return (
      inputs.find((inp) => {
        const acc = (inp.getAttribute('accept') || '').trim().toLowerCase();
        return acc === '*' || acc === '*/*' || (!acc.includes('image') && !acc.includes('video') && !acc.includes('audio'));
      }) || null
    );
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function attachPdfInMainWorld({ filename, mimeType, dataBase64 }) {
    const bytes = base64ToUint8Array(dataBase64);
    const pdfFile = new File([bytes], filename, { type: mimeType || 'application/pdf' });
    const dt = new DataTransfer();
    dt.items.add(pdfFile);

    // Strategy 1: If a non-media <input type="file"> is already in DOM, use it directly
    let existingInput = findExistingDocumentInput();
    if (existingInput) {
      existingInput.files = dt.files;
      existingInput.dispatchEvent(new Event('input', { bubbles: true }));
      existingInput.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, method: 'existing_input' };
    }

    // Strategy 2: Open Attach menu -> arm click interceptor -> click "Document"
    const attachBtn = findAttachButton();
    if (attachBtn) {
      let docItem = findDocumentMenuItem();
      if (!docItem) {
        attachBtn.click();
        for (let i = 0; i < 15; i++) {
          await sleep(100);
          existingInput = findExistingDocumentInput();
          if (existingInput) {
            existingInput.files = dt.files;
            existingInput.dispatchEvent(new Event('input', { bubbles: true }));
            existingInput.dispatchEvent(new Event('change', { bubbles: true }));
            return { ok: true, method: 'menu_mounted_input' };
          }
          docItem = findDocumentMenuItem();
          if (docItem) break;
        }
      }

      if (docItem) {
        const interceptPromise = new Promise((resolve) => {
          armedTransfer = dt;
          armedResolve = resolve;
          armedTimer = setTimeout(() => {
            disarm();
            resolve({ ok: false, error: 'Document click did not trigger file input.' });
          }, 2000);
        });

        docItem.click();
        const res = await interceptPromise;
        if (res.ok) return res;
      }
    }

    // Strategy 3: MAIN-world Drag & Drop fallback on #main
    const main = document.querySelector('#main');
    const dropTarget =
      main?.querySelector('[data-testid="conversation-panel-messages"]') || main;
    if (dropTarget) {
      const dragInit = { bubbles: true, cancelable: true, dataTransfer: dt };
      dropTarget.dispatchEvent(new DragEvent('dragenter', dragInit));
      await sleep(80);
      dropTarget.dispatchEvent(new DragEvent('dragover', dragInit));
      await sleep(80);
      dropTarget.dispatchEvent(new DragEvent('drop', dragInit));
      return { ok: true, method: 'main_world_drop' };
    }

    return { ok: false, error: 'Could not attach PDF via WhatsApp Web UI.' };
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== 'CNQS_ISOLATED' || msg.type !== 'ATTACH_PDF') return;

    try {
      const result = await attachPdfInMainWorld(msg.payload);
      window.postMessage(
        { source: 'CNQS_MAIN', requestId: msg.requestId, ...result },
        window.location.origin
      );
    } catch (err) {
      disarm();
      window.postMessage(
        {
          source: 'CNQS_MAIN',
          requestId: msg.requestId,
          ok: false,
          error: err?.message || 'Main-world attach error',
        },
        window.location.origin
      );
    }
  });
})();
