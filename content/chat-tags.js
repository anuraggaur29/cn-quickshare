/**
 * Displays a single selected tag ("Prospect" or "Callback") after the learner's
 * name/phone in #main header, or a minimal "+" trigger when blank.
 */
(function () {
  const ns = (window.CNQuickShare = window.CNQuickShare || {});

  const TAGS_ID = 'cnqs-header-tags';
  const MENU_ID = 'cnqs-tag-menu';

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

  async function setTag(chatKey, tagId) {
    if (!chatKey) return;
    if (tagId) {
      tagsCache[chatKey] = tagId;
    } else {
      delete tagsCache[chatKey];
    }
    closeMenu();
    renderTagDisplay(chatKey);

    try {
      if (!chrome.runtime?.id) return;
      const resp = await chrome.runtime.sendMessage({
        type: 'CNQS_SET_CHAT_TAG',
        chatKey,
        tag: tagId || null,
      });
      if (resp?.ok && resp.tags) {
        tagsCache = resp.tags;
        renderTagDisplay(chatKey);
      }
    } catch {
      // Ignore transient errors
    }
  }

  function closeMenu() {
    document.getElementById(MENU_ID)?.remove();
  }

  function openMenu(anchorEl, chatKey) {
    closeMenu();
    const menu = document.createElement('div');
    menu.id = MENU_ID;
    menu.className = 'cnqs-tag-menu';

    const activeTag = chatKey ? tagsCache[chatKey] || null : null;
    const options = [
      { id: 'Prospect', label: 'Prospect', cls: 'prospect' },
      { id: 'Callback', label: 'Callback', cls: 'callback' },
      { id: null, label: 'Clear (Blank)', cls: 'clear' },
    ];

    for (const opt of options) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = `cnqs-tag-menu-item cnqs-tag-menu-${opt.cls}${activeTag === opt.id ? ' is-selected' : ''}`;
      item.textContent = opt.label;
      item.addEventListener('mousedown', (e) => e.stopPropagation());
      item.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setTag(chatKey, opt.id);
      });
      menu.appendChild(item);
    }

    const rect = anchorEl.getBoundingClientRect();
    menu.style.left = `${rect.left}px`;
    menu.style.top = `${rect.bottom + 4}px`;
    document.body.appendChild(menu);

    const onOutsideClick = (ev) => {
      if (!menu.contains(ev.target) && ev.target !== anchorEl) {
        closeMenu();
        document.removeEventListener('click', onOutsideClick, true);
      }
    };
    setTimeout(() => document.addEventListener('click', onOutsideClick, true), 0);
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

  function renderTagDisplay(chatKey) {
    const container = document.getElementById(TAGS_ID);
    if (!container) return;
    container.dataset.chatKey = chatKey || '';

    const activeTag = chatKey ? tagsCache[chatKey] || null : null;
    const btn = container.querySelector('.cnqs-tag-trigger');
    if (!btn) return;

    btn.classList.remove('cnqs-tag-prospect', 'cnqs-tag-callback', 'is-active', 'is-blank');
    if (activeTag === 'Prospect') {
      btn.textContent = 'Prospect';
      btn.title = 'Tagged as Prospect — click to change or clear';
      btn.classList.add('cnqs-tag-prospect', 'is-active');
    } else if (activeTag === 'Callback') {
      btn.textContent = 'Callback';
      btn.title = 'Tagged as Callback — click to change or clear';
      btn.classList.add('cnqs-tag-callback', 'is-active');
    } else {
      btn.textContent = '+';
      btn.title = 'Mark as Prospect or Callback';
      btn.classList.add('is-blank');
    }
  }

  function ensureMounted() {
    const header = document.querySelector('#main header');
    const chatInfo = ns.dom.getActiveChatInfo();
    const chatKey = getStableTagKey(chatInfo);

    if (!header || !chatKey) {
      document.getElementById(TAGS_ID)?.remove();
      closeMenu();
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

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cnqs-tag-pill cnqs-tag-trigger is-blank';
      btn.addEventListener('mousedown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const currentKey = container.dataset.chatKey;
        if (document.getElementById(MENU_ID)) {
          closeMenu();
        } else {
          openMenu(btn, currentKey);
        }
      });
      container.appendChild(btn);
    }

    if (container.parentElement !== titleAnchor.parentElement) {
      titleAnchor.insertAdjacentElement('afterend', container);
    }

    renderTagDisplay(chatKey);
  }

  ns.chatTags = {
    ensureMounted,
    loadTagsFromStorage,
  };
})();
