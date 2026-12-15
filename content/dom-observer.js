/**
 * Resilient WhatsApp Web DOM observer and selector utilities.
 * Uses multi-selector fallbacks and defensive checks without private APIs.
 */
(function () {
  const ns = (window.CNQuickShare = window.CNQuickShare || {});

  function queryFirst(root, selectors) {
    if (!root) return null;
    for (const sel of selectors) {
      try {
        const el = root.querySelector(sel);
        if (el) return el;
      } catch {
        // Ignore invalid selector in older browsers
      }
    }
    return null;
  }

  function isElementVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  /**
   * Check whether WhatsApp Web has an active chat open and composer loaded.
   */
  function isChatComposerReady() {
    const main = document.querySelector('#main');
    if (!main) return false;
    const header = main.querySelector('header');
    const footer = main.querySelector('footer');
    if (!header || !footer) return false;

    const composer = queryFirst(footer, [
      'div[contenteditable="true"][data-tab="10"]',
      'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"]',
    ]);
    return Boolean(composer && isElementVisible(footer));
  }

  /**
   * Extract a stable identifier + display title for the currently open chat.
   */
  function getActiveChatInfo() {
    const main = document.querySelector('#main');
    if (!main) return null;
    const header = main.querySelector('header');
    if (!header) return null;

    const titleEl = queryFirst(header, [
      '[data-testid="conversation-info-header-chat-title"]',
      'span[title][dir="auto"]',
      'span[title]',
      'div[role="button"] span[dir="auto"]',
    ]);

    const title = (titleEl?.getAttribute('title') || titleEl?.textContent || '').trim();
    if (!title) return null;

    // Include avatar img src or data-id if available to distinguish identical names
    const avatarImg = header.querySelector('img[src]');
    const avatarHint = avatarImg ? avatarImg.getAttribute('src').slice(-32) : '';

    // Check first/last message data-id for JID hint (e.g. "true_9198...@c.us_...")
    const msgWithId = main.querySelector('[data-id]');
    let jidHint = '';
    if (msgWithId) {
      const rawId = msgWithId.getAttribute('data-id') || '';
      const parts = rawId.split('_');
      if (parts.length >= 2) {
        jidHint = parts[1];
      }
    }

    const chatKey = `${title}::${jidHint || avatarHint}`;
    return {
      title,
      chatKey,
      jidHint: jidHint || null,
    };
  }

  /**
   * Locate the WhatsApp Web Attach (+) / Paperclip button in #main footer.
   */
  function findAttachButton() {
    const footer = document.querySelector('#main footer');
    if (!footer) return null;

    const directBtn = queryFirst(footer, [
      '[data-testid="attach-menu-plus"]',
      'button[aria-label*="Attach" i]',
      'button[title*="Attach" i]',
      'div[role="button"][aria-label*="Attach" i]',
      'div[role="button"][title*="Attach" i]',
    ]);
    if (directBtn && isElementVisible(directBtn)) return directBtn;

    const icon = queryFirst(footer, [
      'span[data-icon="plus"]',
      'span[data-icon="attach-menu-plus"]',
      'span[data-icon="clip"]',
      'span[data-icon="plus-rounded"]',
    ]);
    if (icon) {
      const clickable = icon.closest('button, [role="button"]');
      if (clickable && isElementVisible(clickable)) return clickable;
    }
    return null;
  }

  /**
   * Locate the Document <input type="file"> (distinct from image/video input).
   */
  function findDocumentFileInput() {
    // 1. Explicit document menu item container
    const docMenuItem = queryFirst(document, [
      '[data-testid="mi-attach-document"]',
      'li[data-animate-dropdown-item="true"] input[type="file"][accept="*"]',
    ]);
    if (docMenuItem) {
      if (docMenuItem.tagName === 'INPUT') return docMenuItem;
      const nestedInput = docMenuItem.querySelector('input[type="file"]');
      if (nestedInput) return nestedInput;
    }

    // 2. Any file input accepting "*" or not restricted to image/video
    const allInputs = Array.from(document.querySelectorAll('input[type="file"]'));
    const exactStar = allInputs.find((inp) => {
      const acc = (inp.getAttribute('accept') || '').trim();
      return acc === '*' || acc === '*/*' || acc === 'application/pdf';
    });
    if (exactStar) return exactStar;

    // 3. Fallback: file input that does NOT have image/* or video/*
    const nonMedia = allInputs.find((inp) => {
      const acc = (inp.getAttribute('accept') || '').toLowerCase();
      return !acc.includes('image') && !acc.includes('video') && !acc.includes('audio');
    });
    return nonMedia || null;
  }

  /**
   * Locate the active chat drop target (#main) for DragEvent attachment fallback.
   */
  function findChatDropTarget() {
    const main = document.querySelector('#main');
    if (!main) return null;
    return (
      queryFirst(main, [
        '[data-testid="conversation-panel-messages"]',
        'div[role="application"]',
        'div[tabindex="-1"]',
      ]) || main
    );
  }

  /**
   * Locate the Send button inside WhatsApp's Document/Media Preview overlay
   * (never the main chat footer's send button).
   */
  function findPreviewSendButton() {
    const candidates = [
      '[data-testid="media-editor-send"]',
      '[data-testid="send"]',
      'div[role="button"][aria-label*="Send" i]',
      'button[aria-label*="Send" i]',
      'div[aria-label*="Send" i]',
      '[data-icon*="send" i]',
    ];

    const footer = document.querySelector('#main footer');
    const header = document.querySelector('#main header');
    for (const sel of candidates) {
      const matches = Array.from(document.querySelectorAll(sel));
      for (const el of matches) {
        if (footer && footer.contains(el)) continue;
        if (header && header.contains(el)) continue;
        const clickable = el.closest('button, [role="button"]') || el;
        if (isElementVisible(clickable)) {
          return clickable;
        }
      }
    }
    return null;
  }

  /**
   * Get outgoing message elements currently rendered in #main.
   */
  function getOutgoingMessages() {
    const main = document.querySelector('#main');
    if (!main) return [];
    return Array.from(main.querySelectorAll('div.message-out'));
  }

  /**
   * Inspect delivery status icon on a specific outgoing message element.
   * Distinguishes:
   * - 'delivered_confirmed': double check (msg-dblcheck / msg-dblcheck-ack)
   * - 'sent_confirmed': single check (msg-check)
   * - 'uploading': clock icon (msg-time)
   * - 'unknown': no recognizable status icon found
   */
  function inspectMessageDeliveryStatus(msgEl) {
    if (!msgEl) return 'unknown';

    if (
      msgEl.querySelector('span[data-icon="msg-dblcheck-ack"]') ||
      msgEl.querySelector('span[data-icon="msg-dblcheck"]')
    ) {
      return 'delivered_confirmed';
    }
    if (msgEl.querySelector('span[data-icon="msg-check"]')) {
      return 'sent_confirmed';
    }
    if (msgEl.querySelector('span[data-icon="msg-time"]')) {
      return 'uploading';
    }
    return 'unknown';
  }

  /**
   * Observe WhatsApp Web DOM changes to detect chat switches and composer mounts.
   */
  function observeWhatsAppDOM(onChange) {
    let rafPending = false;
    const trigger = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        onChange();
      });
    };

    const observer = new MutationObserver(trigger);
    const root = document.querySelector('#app') || document.body;
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }

  ns.dom = {
    isChatComposerReady,
    getActiveChatInfo,
    findAttachButton,
    findDocumentFileInput,
    findChatDropTarget,
    findPreviewSendButton,
    getOutgoingMessages,
    inspectMessageDeliveryStatus,
    observeWhatsAppDOM,
  };
})();
