/**
 * Injects compact Prospect / Callback tag pills right after the learner's name
 * or phone number in WhatsApp Web's chat header (#main header).
 */
(function () {
  const ns = (window.CNQuickShare = window.CNQuickShare || {});

  const TAGS_ID = 'cnqs-header-tags';
  const TAG_OPTIONS = [
    { id: 'Prospect', label: 'Prospect', cls: 'prospect' },
    { id: 'Callback', label: 'Callback', cls: 'callback' },
  ];

  let tagsCache = {};
  let loadedOnce = false;

  function getStableTagKey(chatInfo) {
    if (!chatInfo) return null;
    return chatInfo.jidHint || chatInfo.title || null;
  }

  async function loadTagsFromStorage() {
    try {
      if (!chrome.runtime?.id) return;
      const resp = await chrome.runtime.sendMessage({ type: 'CNQS_GET_CHAT_TAGS' });
      if (resp?.ok && resp.tags) {
        tagsCache = resp.tags;
        loadedOnce = true;
        ensureMounted();
      }
    } catch {
      // Ignore transient reload errors
    }
  }

  async function toggleTag(chatKey, tagId) {
    if (!chatKey) return;
    const current = tagsCache[chatKey] || null;
    const nextTag = current === tagId ? null : tagId;
    if (nextTag) {
      tagsCache[chatKey] = nextTag;
    } else {
      delete tagsCache[chatKey];
    }
    updateTagPills(chatKey);

    try {
      if (!chrome.runtime?.id) return;
      const resp = await chrome.runtime.sendMessage({
        type: 'CNQS_SET_CHAT_TAG',
        chatKey,
        tag: nextTag,
      });
      if (resp?.ok && resp.tags) {
        tagsCache = resp.tags;
        updateTagPills(chatKey);
      }
    } catch {
      // Ignore transient errors
    }
  }

  function findHeaderTitleContainer(header) {
    if (!header) return null;
    const titleEl =
      header.querySelector('[data-testid="conversation-info-header-chat-title"]') ||
      header.querySelector('span[title][dir="auto"]') ||
      header.querySelector('span[title]');
    if (!titleEl) return null;
    return titleEl.closest('div[role="button"]') || titleEl.parentElement;
  }

  function updateTagPills(chatKey) {
    const container = document.getElementById(TAGS_ID);
    if (!container) return;
    const activeTag = chatKey ? tagsCache[chatKey] || null : null;
    container.dataset.chatKey = chatKey || '';

    for (const btn of container.querySelectorAll('.cnqs-tag-pill')) {
      const tagId = btn.dataset.tagId;
      btn.classList.toggle('is-active', activeTag === tagId);
    }
  }

  function ensureMounted() {
    const header = document.querySelector('#main header');
    const chatInfo = ns.dom.getActiveChatInfo();
    const chatKey = getStableTagKey(chatInfo);

    if (!header || !chatKey) {
      document.getElementById(TAGS_ID)?.remove();
      return;
    }

    if (!loadedOnce) {
      loadedOnce = true;
      loadTagsFromStorage();
    }

    const titleAnchor = findHeaderTitleContainer(header);
    if (!titleAnchor || !titleAnchor.parentElement) return;

    let container = document.getElementById(TAGS_ID);
    if (!container) {
      container = document.createElement('div');
      container.id = TAGS_ID;
      container.className = 'cnqs-header-tags';

      for (const opt of TAG_OPTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `cnqs-tag-pill cnqs-tag-${opt.cls}`;
        btn.dataset.tagId = opt.id;
        btn.textContent = opt.label;
        btn.title = `Toggle "${opt.label}" tag for this chat`;

        // Prevent clicking tag pills from opening WhatsApp's Contact Info drawer
        btn.addEventListener('mousedown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const currentKey = container.dataset.chatKey;
          toggleTag(currentKey, opt.id);
        });
        container.appendChild(btn);
      }
    }

    if (container.parentElement !== titleAnchor.parentElement) {
      titleAnchor.insertAdjacentElement('afterend', container);
    }

    updateTagPills(chatKey);
  }

  ns.chatTags = {
    ensureMounted,
    loadTagsFromStorage,
  };
})();
