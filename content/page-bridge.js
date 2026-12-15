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

  function findPreviewSendButton() {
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
        if (isVisible(btn)) return btn;
      }
    }
    return null;
  }

  function isPreviewOpen() {
    const captionBox = document.querySelector('div[aria-label*="caption" i][contenteditable="true"]');
    if (captionBox && isVisible(captionBox)) return true;

    const composer = document.querySelector('#main footer div[contenteditable="true"]');
    if (composer && isVisible(composer)) return false;

    return Boolean(findPreviewSendButton());
  }

  async function waitForPreview(timeoutMs = 3500) {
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

    const allEls = Array.from(document.querySelectorAll('span, div, li, button'));
    for (const el of allEls) {
      if (!isVisible(el)) continue;
      if (el.children.length === 0 && (el.textContent || '').trim() === 'Document') {
        return el.closest('li, [role="menuitem"], [role="button"], button') || el;
      }
    }
    return null;
  }

  function findPreviewAddButton() {
    const footer = document.querySelector('#main footer');
    const header = document.querySelector('#main header');
    const selectors = [
      '[data-testid="add-more-media"]',
      'button[aria-label*="Add" i]',
      'div[role="button"][aria-label*="Add" i]',
      'span[data-icon="plus"]',
      'span[data-icon="plus-rounded"]',
      'svg[data-icon="plus"]',
    ];
    for (const sel of selectors) {
      const matches = Array.from(document.querySelectorAll(sel));
      for (const el of matches) {
        if (footer && footer.contains(el)) continue;
        if (header && header.contains(el)) continue;
        const btn = el.closest('button, [role="button"]') || el;
        // Must be in the bottom area of the preview (near thumbnails)
        if (isVisible(btn)) {
          const rect = btn.getBoundingClientRect();
          if (rect.top > window.innerHeight * 0.5) {
            return btn;
          }
        }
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

  function buildDataTransfer({ filename, mimeType, dataBase64 }) {
    const bytes = base64ToUint8Array(dataBase64);
    const pdfFile = new File([bytes], filename, { type: mimeType || 'application/pdf' });
    const dt = new DataTransfer();
    dt.items.add(pdfFile);
    return dt;
  }

  async function attachFirstPdf(payload) {
    const dt = buildDataTransfer(payload);

    // Strategy 1: Paste directly into the active chat composer
    closeAttachMenuIfOpen();
    await sleep(80);
    const composer = document.querySelector('#main footer div[contenteditable="true"]');
    if (composer) {
      try {
        composer.focus();
        composer.dispatchEvent(
          new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt })
        );
        if (await waitForPreview(3500)) {
          return { ok: true, method: 'paste' };
        }
      } catch {}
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
        const menuContainer = docItem.closest('ul, [role="menu"], [role="dialog"], div');
        const menuInput =
          docItem.querySelector('input[type="file"]') ||
          menuContainer?.querySelector('input[type="file"][accept="*"]') ||
          menuContainer?.querySelector('input[type="file"]:not([accept*="image"])');

        if (menuInput) {
          menuInput.files = dt.files;
          menuInput.dispatchEvent(new Event('input', { bubbles: true }));
          menuInput.dispatchEvent(new Event('change', { bubbles: true }));
          if (await waitForPreview(3000)) {
            return { ok: true, method: 'menu_input' };
          }
        }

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
        if (res.ok && (await waitForPreview(3000))) {
          return { ok: true, method: 'input_click_intercept' };
        }
      }
    }

    // Strategy 3: Drag & Drop onto #main
    closeAttachMenuIfOpen();
    await sleep(100);
    const dropTarget =
      document.querySelector('#main [data-testid="conversation-panel-messages"]') ||
      document.querySelector('#main');
    if (dropTarget) {
      const dragInit = { bubbles: true, cancelable: true, dataTransfer: dt };
      dropTarget.dispatchEvent(new DragEvent('dragenter', dragInit));
      await sleep(80);
      dropTarget.dispatchEvent(new DragEvent('dragover', dragInit));
      await sleep(80);
      dropTarget.dispatchEvent(new DragEvent('drop', dragInit));
      if (await waitForPreview(2500)) {
        return { ok: true, method: 'main_world_drop' };
      }
    }

    return {
      ok: false,
      error: `WhatsApp document preview did not open for "${payload.filename}".`,
    };
  }

  async function addPdfToOpenPreview(payload) {
    if (!isPreviewOpen()) {
      return attachFirstPdf(payload);
    }

    const dt = buildDataTransfer(payload);

    // Strategy 1: Click the preview's "+" (Add file) button with input.click() armed
    const addBtn = findPreviewAddButton();
    if (addBtn) {
      const interceptPromise = new Promise((resolve) => {
        armedTransfer = dt;
        armedResolve = resolve;
        armedTimer = setTimeout(() => {
          disarm();
          resolve({ ok: false, error: 'Preview + button did not call input.click().' });
        }, 2000);
      });

      addBtn.click();
      const res = await interceptPromise;
      if (res.ok) {
        await sleep(700);
        return { ok: true, method: 'preview_add_btn' };
      }
    }

    // Strategy 2: Paste into preview / caption box or drop onto preview container
    const sendBtn = findPreviewSendButton();
    const previewContainer = sendBtn?.closest('div[tabindex="-1"], div[data-animate-modal-popup="true"]') || document.querySelector('#main');
    if (previewContainer) {
      const dragInit = { bubbles: true, cancelable: true, dataTransfer: dt };
      previewContainer.dispatchEvent(new DragEvent('dragenter', dragInit));
      await sleep(60);
      previewContainer.dispatchEvent(new DragEvent('dragover', dragInit));
      await sleep(60);
      previewContainer.dispatchEvent(new DragEvent('drop', dragInit));
      await sleep(350);
      return { ok: true, method: 'preview_drop' };
    }

    return {
      ok: false,
      error: `Could not add "${payload.filename}" to open WhatsApp preview.`,
    };
  }

  async function clickPreviewSend() {
    const sendBtn = findPreviewSendButton();
    if (!sendBtn) {
      return { ok: false, error: 'Preview Send button not found.' };
    }

    // Dispatch full pointer/mouse click sequence in MAIN world so React always handles it
    const rect = sendBtn.getBoundingClientRect();
    const coords = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };
    sendBtn.dispatchEvent(new PointerEvent('pointerdown', coords));
    sendBtn.dispatchEvent(new MouseEvent('mousedown', coords));
    sendBtn.dispatchEvent(new PointerEvent('pointerup', coords));
    sendBtn.dispatchEvent(new MouseEvent('mouseup', coords));
    sendBtn.click();

    // Wait up to 6s for preview overlay to close
    const start = Date.now();
    while (Date.now() - start < 6000) {
      if (!isPreviewOpen()) {
        return { ok: true };
      }
      await sleep(120);
    }

    // Fallback: press Enter on caption input if preview is still open
    const caption = document.querySelector('div[aria-label*="caption" i][contenteditable="true"]');
    if (caption) {
      caption.focus();
      caption.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true })
      );
      await sleep(800);
      if (!isPreviewOpen()) {
        return { ok: true };
      }
    }

    return { ok: false, error: 'Clicked Send, but WhatsApp preview did not close.' };
  }

  function pasteTextIntoComposer({ text }) {
    const composer = document.querySelector('#main footer div[contenteditable="true"]');
    if (!composer) {
      return { ok: false, error: 'WhatsApp chat composer not found.' };
    }
    composer.focus();
    const dt = new DataTransfer();
    dt.setData('text/plain', text);
    composer.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      })
    );
    return { ok: true };
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== 'CNQS_ISOLATED') return;

    try {
      let result;
      if (msg.type === 'ATTACH_FIRST_PDF') {
        result = await attachFirstPdf(msg.payload);
      } else if (msg.type === 'ADD_PDF_TO_PREVIEW') {
        result = await addPdfToOpenPreview(msg.payload);
      } else if (msg.type === 'CLICK_PREVIEW_SEND') {
        result = await clickPreviewSend();
      } else if (msg.type === 'PASTE_TEXT') {
        result = pasteTextIntoComposer(msg.payload);
      } else {
        return;
      }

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
          error: err?.message || 'Main-world bridge error',
        },
        window.location.origin
      );
    }
  });
})();
