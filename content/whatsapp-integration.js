/**
 * Main entry point for CN QuickShare on WhatsApp Web.
 * Coordinates DOM observation, composer button injection, readiness sync,
 * and sending engine callbacks.
 */
(function () {
  const ns = (window.CNQuickShare = window.CNQuickShare || {});

  let lastChatKey = null;
  let readinessTimer = null;

  async function refreshReadiness() {
    try {
      const resp = await chrome.runtime.sendMessage({ type: 'CNQS_GET_READINESS' });
      if (resp?.ok && resp.packages) {
        ns.composerButtons.setReadiness(resp.packages);
      }
    } catch {
      // Extension context may be reloading; ignore transient errors
    }
  }

  function handleDomTick() {
    const mounted = ns.composerButtons.ensureMounted();
    if (!mounted) {
      if (lastChatKey !== null) {
        lastChatKey = null;
        ns.sendingEngine.handleChatChange();
      }
      return;
    }

    const chatInfo = ns.dom.getActiveChatInfo();
    const currentKey = chatInfo?.chatKey || null;
    if (currentKey !== lastChatKey) {
      lastChatKey = currentKey;
      ns.sendingEngine.handleChatChange();
      refreshReadiness();
    }
  }

  function init() {
    ns.composerButtons.onPackageClick((packageId) => {
      ns.sendingEngine.startPackageSend(packageId, { autoSend: true });
    });

    // Allow dragging any CN QuickShare package button and dropping it onto #main
    document.addEventListener(
      'dragover',
      (e) => {
        if (!e.dataTransfer?.types?.includes('application/x-cnqs-package')) return;
        const main = e.target?.closest?.('#main');
        if (!main) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      },
      true
    );

    document.addEventListener(
      'drop',
      (e) => {
        if (!e.dataTransfer?.types?.includes('application/x-cnqs-package')) return;
        const main = e.target?.closest?.('#main');
        if (!main) return;
        e.preventDefault();
        e.stopPropagation();
        main.classList.remove('cnqs-drop-target');
        const packageId = e.dataTransfer.getData('application/x-cnqs-package');
        if (packageId) {
          ns.sendingEngine.startPackageSend(packageId, { autoSend: false });
        }
      },
      true
    );

    ns.progressPanel.setCallbacks({
      onPause: () => ns.sendingEngine.pause(),
      onResume: () => ns.sendingEngine.resume(),
      onCancel: () => ns.sendingEngine.cancel(),
      onRetryUncertain: () => ns.sendingEngine.retryUncertain(),
      onSkipUncertain: () => ns.sendingEngine.skipUncertain(),
      onRetryFailed: () => ns.sendingEngine.retryFailed(),
    });

    ns.dom.observeWhatsAppDOM(handleDomTick);
    handleDomTick();
    refreshReadiness();

    // Refresh readiness when user returns to WhatsApp tab after editing library
    window.addEventListener('focus', () => {
      refreshReadiness();
    });

    // Periodic lightweight readiness check (every 10s while visible)
    readinessTimer = setInterval(() => {
      if (!document.hidden && ns.dom.isChatComposerReady()) {
        refreshReadiness();
      }
    }, 10000);

    window.addEventListener('beforeunload', () => {
      if (readinessTimer) clearInterval(readinessTimer);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
