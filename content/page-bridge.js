/**
 * Runs in the MAIN world of https://web.whatsapp.com/ so File, DataTransfer,
 * ClipboardEvent, DragEvent, and HTMLInputElement.prototype.click share
 * WhatsApp Web's exact JS realm.
 * Only activates when explicitly triggered by CN QuickShare.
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
      return;
    }
    return ORIGINAL_INPUT_CLICK.apply(this, args);
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

  function isPreviewOpen() {
    const footer = document.querySelector('#main footer');
    const header = document.querySelector('#main header');
    const selectors = [
      '[data-testid="media-editor-send"]',
      '[data-testid="send"]',
      'div[role="button"][aria-label*="Send" i]',
      'button[aria-label*="Send" i]',
      'div[aria-label*="Send" i]',
      '[data-icon*="send" i]',
    ];
    for (const sel of selectors) {
      const matches = Array.from(document.querySelectorAll(sel));
      for (const el of matches) {
        if (footer && footer.contains(el)) continue;
        if (header && header.contains(el)) continue;
        const btn = el.closest('button, [role="button"]') || el;
        if (isVisible(btn)) return true;
      }
    }
    return false;
  }

  async function waitForPreview(timeoutMs = 2500) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (isPreviewOpen()) return true;
      await sleep(100);
    }
    return false;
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

    // Look for any visible leaf span/div with exact text "Document" inside the popup menu
    const allEls = Array.from(document.querySelectorAll('span, div, li, button'));
    for (const el of allEls) {
      if (!isVisible(el)) continue;
      if (el.children.length === 0 && (el.textContent || '').trim() === 'Document') {
        return el.closest('li, [role="menuitem"], [role="button"], button') || el;
      }
    }
    return null;
  }

  function closeAttachMenuIfOpen() {
    if (findDocumentMenuItem()) {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true })
      );
    }
  }

  async function attachPdfInMainWorld({ filename, mimeType, dataBase64 }) {
    const bytes = base64ToUint8Array(dataBase64);
    const pdfFile = new File([bytes], filename, { type: mimeType || 'application/pdf' });
    const dt = new DataTransfer();
    dt.items.add(pdfFile);

    // Strategy 1: ClipboardEvent('paste') on the active chat composer
    closeAttachMenuIfOpen();
    await sleep(80);
    const composer = document.querySelector('#main footer div[contenteditable="true"]');
    if (composer) {
      try {
        composer.focus();
        const pasteEvt = new ClipboardEvent('paste', {
          bubbles: true,
          cancelable: true,
          clipboardData: dt,
        });
        composer.dispatchEvent(pasteEvt);
        if (await waitForPreview(3500)) {
          console.debug('[CN QuickShare] Attached via paste:', filename);
          return { ok: true, method: 'paste' };
        }
      } catch (e) {
        console.debug('[CN QuickShare] Paste strategy failed:', e);
      }
    }

    // Strategy 2: Open Attach menu -> arm input.click() interceptor -> click "Document"
    const attachBtn = findAttachButton();
    if (attachBtn) {
      let docItem = findDocumentMenuItem();
      if (!docItem) {
        attachBtn.click();
        for (let i = 0; i < 15; i++) {
          await sleep(100);
          docItem = findDocumentMenuItem();
          if (docItem) break;
        }
      }

      if (docItem) {
        // Check if WhatsApp mounted an <input type="file"> inside the menu
        const menuContainer = docItem.closest('ul, [role="menu"], [role="dialog"], div');
        const menuInput =
          docItem.querySelector('input[type="file"]') ||
          menuContainer?.querySelector('input[type="file"][accept="*"]') ||
          menuContainer?.querySelector('input[type="file"]:not([accept*="image"])');

        if (menuInput) {
          menuInput.files = dt.files;
          menuInput.dispatchEvent(new Event('input', { bubbles: true }));
          menuInput.dispatchEvent(new Event('change', { bubbles: true }));
          if (await waitForPreview(2500)) {
            console.debug('[CN QuickShare] Attached via menu input:', filename);
            return { ok: true, method: 'menu_input' };
          }
        }

        // Otherwise arm HTMLInputElement.prototype.click interceptor and click Document
        const interceptPromise = new Promise((resolve) => {
          armedTransfer = dt;
          armedResolve = resolve;
          armedTimer = setTimeout(() => {
            disarm();
            resolve({ ok: false, error: 'Document click did not call input.click().' });
          }, 2000);
        });

        docItem.click();
        const res = await interceptPromise;
        if (res.ok && (await waitForPreview(2500))) {
          console.debug('[CN QuickShare] Attached via click intercept:', filename);
          return { ok: true, method: 'input_click_intercept' };
        }
      }
    }

    // Strategy 3: Close attach menu and dispatch Drag & Drop onto #main
    closeAttachMenuIfOpen();
    await sleep(120);
    const dropTargets = [
      document.querySelector('#main [data-testid="conversation-panel-messages"]'),
      document.querySelector('#main'),
    ].filter(Boolean);

    for (const target of dropTargets) {
      const dragInit = { bubbles: true, cancelable: true, dataTransfer: dt };
      target.dispatchEvent(new DragEvent('dragenter', dragInit));
      await sleep(80);
      target.dispatchEvent(new DragEvent('dragover', dragInit));
      await sleep(80);
      target.dispatchEvent(new DragEvent('drop', dragInit));
      if (await waitForPreview(2000)) {
        console.debug('[CN QuickShare] Attached via drop:', filename);
        return { ok: true, method: 'main_world_drop' };
      }
    }

    return {
      ok: false,
      error: `WhatsApp document preview did not open for "${filename}".`,
    };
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
