/**
 * Displays a clean Status dropdown ("Blank", "Prospect", "Callback")
 * right below the CN QuickShare bar (outside #main header so clicking it
 * never triggers WhatsApp's Contact Info drawer).
 */
(function () {
  const ns = (window.CNQuickShare = window.CNQuickShare || {});

  const STATUS_BAR_ID = 'cnqs-status-bar';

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
    renderStatusUI(chatKey);

    try {
      if (!chrome.runtime?.id) return;
      const resp = await chrome.runtime.sendMessage({
        type: 'CNQS_SET_CHAT_TAG',
        chatKey,
        tag: tagId || null,
      });
      if (resp?.ok && resp.tags) {
        tagsCache = resp.tags;
        renderStatusUI(chatKey);
      }
    } catch {
      // Ignore transient errors
    }
  }

  function renderStatusUI(chatKey) {
    const bar = document.getElementById(STATUS_BAR_ID);
    if (!bar) return;
    bar.dataset.chatKey = chatKey || '';

    const activeTag = chatKey ? tagsCache[chatKey] || '' : '';
    const select = bar.querySelector('.cnqs-status-select');
    const pill = bar.querySelector('.cnqs-status-badge');

    if (select && select.value !== activeTag) {
      select.value = activeTag;
    }

    bar.classList.remove('is-prospect', 'is-callback');
    if (activeTag === 'Prospect') {
      bar.classList.add('is-prospect');
      if (pill) pill.textContent = 'Prospect';
    } else if (activeTag === 'Callback') {
      bar.classList.add('is-callback');
      if (pill) pill.textContent = 'Callback';
    } else {
      if (pill) pill.textContent = '';
    }
  }

  function ensureMounted() {
    const cnqsBar = document.getElementById('cnqs-composer-bar');
    const chatInfo = ns.dom.getActiveChatInfo();
    const chatKey = getStableTagKey(chatInfo);

    if (!cnqsBar || !chatKey) {
      document.getElementById(STATUS_BAR_ID)?.remove();
      return;
    }

    if (!loadedOnce) {
      loadedOnce = true;
      loadTagsFromStorage();
    }

    let statusBar = document.getElementById(STATUS_BAR_ID);
    if (!statusBar) {
      statusBar = document.createElement('div');
      statusBar.id = STATUS_BAR_ID;
      statusBar.className = 'cnqs-status-bar';

      const arrow = document.createElement('span');
      arrow.className = 'cnqs-status-arrow';
      arrow.textContent = '↳ Status:';

      const select = document.createElement('select');
      select.className = 'cnqs-status-select';
      select.title = 'Set learner status (Prospect, Callback, or Blank)';
      select.innerHTML = `
        <option value="">— Blank —</option>
        <option value="Prospect">Prospect</option>
        <option value="Callback">Callback</option>
      `;

      select.addEventListener('change', (e) => {
        e.stopPropagation();
        const currentKey = statusBar.dataset.chatKey;
        setTag(currentKey, select.value);
      });

      const badge = document.createElement('span');
      badge.className = 'cnqs-status-badge';

      statusBar.appendChild(arrow);
      statusBar.appendChild(select);
      statusBar.appendChild(badge);
    }

    if (statusBar.previousElementSibling !== cnqsBar) {
      cnqsBar.insertAdjacentElement('afterend', statusBar);
    }

    renderStatusUI(chatKey);
  }

  ns.chatTags = {
    ensureMounted,
    loadTagsFromStorage,
  };
})();
