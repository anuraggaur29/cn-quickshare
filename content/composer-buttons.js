/**
 * Injects and manages the three CN QuickShare package buttons near the
 * WhatsApp Web message composer (#main footer).
 */
(function () {
  const ns = (window.CNQuickShare = window.CNQuickShare || {});

  const BAR_ID = 'cnqs-composer-bar';

  const PACKAGES = [
    {
      id: 'fsd_mern',
      label: 'FSD MERN',
      title: 'Send FSD MERN Details (8 PDFs)',
      accent: 'mern',
    },
    {
      id: 'fsd_springboot',
      label: 'FSD SpringBOOT',
      title: 'Send FSD SpringBOOT Details (8 PDFs)',
      accent: 'springboot',
    },
    {
      id: 'data_analytics',
      label: 'Data Analytics',
      title: 'Send Data Analytics (DA) Details (5 PDFs)',
      accent: 'da',
    },
    {
      id: 'data_science',
      label: 'Data Science',
      title: 'Send Data Science (DSC) Details (5 PDFs)',
      accent: 'dsc',
    },
    {
      id: 'gen_ai',
      label: 'Gen AI',
      title: 'Send Gen AI Details (2 PDFs)',
      accent: 'genai',
    },
    {
      id: 'genai_jb',
      label: 'GenAI JB',
      title: 'Send GenAI Job Bootcamp Details (3 PDFs)',
      accent: 'genaijb',
    },
  ];

  const PDF_ICON_SVG = `<svg class="cnqs-btn-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 1.5h5.5L13 5v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M9.5 1.5V5H13" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M5.5 9.5h5M5.5 12h3.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
  </svg>`;

  let lastReadiness = null;
  let lastCustomPackages = [];
  let isBusy = false;
  let clickHandler = null;

  function formatLearnerName(rawTitle, mode) {
    const clean = (rawTitle || '').trim();
    if (!clean) return 'there';
    // If the chat title is a phone number (e.g. +91 98765 43210), fallback to 'there'
    if (/^[+\d\s\-()]+$/.test(clean)) return 'there';
    if (mode === 'full') return clean;
    return clean.split(/\s+/)[0] || clean;
  }

  function pasteIntroMessage() {
    try {
      if (!chrome.runtime?.id) throw new Error('Extension context invalidated');
    } catch {
      alert('CN QuickShare was reloaded. Please refresh this WhatsApp Web tab (F5).');
      return;
    }

    chrome.runtime.sendMessage({ type: 'CNQS_GET_SETTINGS' }, (resp) => {
      const settings = resp?.settings || {};
      const chatInfo = ns.dom.getActiveChatInfo();
      const learnerName = formatLearnerName(chatInfo?.title, settings.learnerNameMode || 'first');
      const myName = (settings.counselorName || 'Anurag').trim();
      const role = (settings.counselorRole || 'Senior Program Consultant').trim();
      const template =
        settings.introTemplate ||
        'Hi {{learner_name}}\n{{my_name}} this side from Coding Ninjas\n{{role}}\nSharing the program details below:';

      const text = template
        .replace(/\{\{\s*learner_name\s*\}\}/gi, learnerName)
        .replace(/\{\{\s*my_name\s*\}\}/gi, myName)
        .replace(/\{\{\s*role\s*\}\}/gi, role);

      const requestId = `cnqs_intro_${Date.now()}`;
      window.postMessage(
        {
          source: 'CNQS_ISOLATED',
          type: 'PASTE_TEXT',
          requestId,
          payload: { text },
        },
        window.location.origin
      );
    });
  }

  function createBarElement() {
    const bar = document.createElement('div');
    bar.id = BAR_ID;
    bar.className = 'cnqs-bar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'CN QuickShare Package Sender');

    const brand = document.createElement('span');
    brand.className = 'cnqs-brand';
    brand.textContent = 'CN QuickShare';
    bar.appendChild(brand);

    const btnGroup = document.createElement('div');
    btnGroup.className = 'cnqs-btn-group';
    btnGroup.id = 'cnqs-btn-group';
    renderPackageButtonsIntoGroup(btnGroup);
    bar.appendChild(btnGroup);

    const introBtn = document.createElement('button');
    introBtn.type = 'button';
    introBtn.className = 'cnqs-intro-btn';
    introBtn.title = 'Paste customized intro message into chatbox (manual send)';
    introBtn.textContent = 'Intro Msg';
    introBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pasteIntroMessage();
    });
    bar.appendChild(introBtn);

    const libBtn = document.createElement('button');
    libBtn.type = 'button';
    libBtn.className = 'cnqs-lib-btn';
    libBtn.title = 'Open CN QuickShare Resource Library';
    libBtn.textContent = 'Library';
    libBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        if (!chrome.runtime?.id) throw new Error('Extension context invalidated');
        chrome.runtime.sendMessage({ type: 'CNQS_OPEN_DASHBOARD' });
      } catch {
        alert('CN QuickShare was reloaded. Please refresh this WhatsApp Web tab (F5).');
      }
    });
    bar.appendChild(libBtn);

    return bar;
  }

  function ensureMounted() {
    const main = document.querySelector('#main');
    const footer = main?.querySelector('footer');
    if (!main || !footer || !ns.dom.isChatComposerReady()) {
      const existing = document.getElementById(BAR_ID);
      if (existing) existing.remove();
      return false;
    }

    let bar = document.getElementById(BAR_ID);
    if (!bar || bar.parentElement !== footer.parentElement) {
      if (bar) bar.remove();
      bar = createBarElement();
      footer.parentElement.insertBefore(bar, footer);
    }

    updateButtonStates();
    return true;
  }

  function createPackageButtonElement(pkg) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cnqs-pkg-btn cnqs-pkg-${pkg.accent || 'custom'}`;
    btn.dataset.packageId = pkg.id;
    btn.draggable = true;
    btn.title = `Drag & drop ${pkg.label} into the chat to queue PDFs in order`;
    const labelSpan = document.createElement('span');
    labelSpan.className = 'cnqs-btn-label';
    labelSpan.textContent = pkg.label;
    const countSpan = document.createElement('span');
    countSpan.className = 'cnqs-btn-count';
    btn.innerHTML = PDF_ICON_SVG;
    btn.appendChild(labelSpan);
    btn.appendChild(countSpan);

    btn.addEventListener('dragstart', (e) => {
      if (isBusy) {
        e.preventDefault();
        return;
      }
      e.dataTransfer.setData('application/x-cnqs-package', pkg.id);
      e.dataTransfer.effectAllowed = 'copy';
      document.querySelector('#main')?.classList.add('cnqs-drop-target');
    });
    btn.addEventListener('dragend', () => {
      document.querySelector('#main')?.classList.remove('cnqs-drop-target');
    });
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      ns.progressPanel?.showNotice?.({
        title: `Drag & Drop ${pkg.label}`,
        message: `Drag and drop the "${pkg.label}" button into the open chat area to queue all PDFs in order.`,
        type: 'warn',
      });
    });
    return btn;
  }

  function renderPackageButtonsIntoGroup(btnGroup) {
    if (!btnGroup) return;
    btnGroup.innerHTML = '';
    for (const pkg of PACKAGES) {
      btnGroup.appendChild(createPackageButtonElement(pkg));
    }
    for (const cpkg of lastCustomPackages) {
      btnGroup.appendChild(
        createPackageButtonElement({
          id: cpkg.id,
          label: cpkg.buttonLabel || cpkg.name,
          accent: 'custom',
        })
      );
    }
  }

  function updateButtonStates() {
    const bar = document.getElementById(BAR_ID);
    if (!bar) return;

    const btnGroup = bar.querySelector('#cnqs-btn-group');
    const expectedIds = [
      ...PACKAGES.map((p) => p.id),
      ...lastCustomPackages.map((c) => c.id),
    ];
    const currentIds = Array.from(bar.querySelectorAll('.cnqs-pkg-btn')).map(
      (b) => b.dataset.packageId
    );
    if (
      expectedIds.length !== currentIds.length ||
      expectedIds.some((id, idx) => id !== currentIds[idx])
    ) {
      renderPackageButtonsIntoGroup(btnGroup);
    }

    const customMap = new Map(lastCustomPackages.map((c) => [c.id, c]));
    const buttons = bar.querySelectorAll('.cnqs-pkg-btn');
    for (const btn of buttons) {
      const pkgId = btn.dataset.packageId;
      const pkgInfo = lastReadiness?.[pkgId] || customMap.get(pkgId);
      const countEl = btn.querySelector('.cnqs-btn-count');

      btn.disabled = isBusy;
      btn.classList.toggle('cnqs-is-busy', isBusy);

      if (pkgInfo) {
        if (pkgInfo.ready) {
          countEl.textContent = `${pkgInfo.total}`;
          btn.classList.remove('cnqs-pkg-incomplete');
          btn.title = `Drag & drop ${pkgInfo.name} (${pkgInfo.total} PDFs ready)`;
        } else {
          countEl.textContent = `${pkgInfo.readyCount}/${pkgInfo.total}`;
          btn.classList.add('cnqs-pkg-incomplete');
          btn.title = `${pkgInfo.name}: ${pkgInfo.readyCount}/${pkgInfo.total} PDFs uploaded.`;
        }
      } else {
        countEl.textContent = '';
      }
    }
  }

  function setReadiness(packagesReadiness, customPackages = []) {
    lastReadiness = packagesReadiness;
    lastCustomPackages = Array.isArray(customPackages) ? customPackages : [];
    updateButtonStates();
  }

  function setBusy(busy) {
    isBusy = Boolean(busy);
    updateButtonStates();
  }

  function onPackageClick(fn) {
    clickHandler = fn;
  }

  ns.composerButtons = {
    ensureMounted,
    setReadiness,
    setBusy,
    onPackageClick,
  };
})();
