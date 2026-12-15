/**
 * Sequential PDF Sending Engine for WhatsApp Web.
 * Uses WhatsApp Web's normal attachment + document preview UI.
 * Never sends captions, intro text, or merged/zipped files.
 */
(function () {
  const ns = (window.CNQuickShare = window.CNQuickShare || {});

  let activeSession = null;
  let isLoopRunning = false;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function callPageBridge(type, payload = {}, timeoutMs = 12000) {
    return new Promise((resolve) => {
      const requestId = `cnqs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let timer = null;

      const onMessage = (event) => {
        if (event.source !== window) return;
        const msg = event.data;
        if (!msg || msg.source !== 'CNQS_MAIN' || msg.requestId !== requestId) return;
        window.removeEventListener('message', onMessage);
        if (timer) clearTimeout(timer);
        resolve(msg);
      };

      window.addEventListener('message', onMessage);
      timer = setTimeout(() => {
        window.removeEventListener('message', onMessage);
        resolve({ ok: false, error: 'Timed out waiting for WhatsApp Web page bridge.' });
      }, timeoutMs);

      window.postMessage(
        {
          source: 'CNQS_ISOLATED',
          type,
          requestId,
          payload,
        },
        window.location.origin
      );
    });
  }

  async function waitForCondition(predicate, { timeoutMs = 10000, intervalMs = 150, abortCheck } = {}) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (abortCheck) {
        const abortReason = abortCheck();
        if (abortReason) throw new Error(abortReason);
      }
      const res = predicate();
      if (res) return res;
      await sleep(intervalMs);
    }
    return null;
  }

  function assertChatUnchanged(session) {
    if (!navigator.onLine) {
      return 'Network disconnected. Sending stopped safely.';
    }
    if (!ns.dom.isChatComposerReady()) {
      return 'WhatsApp chat composer is no longer active.';
    }
    const currentChat = ns.dom.getActiveChatInfo();
    if (!currentChat || currentChat.chatKey !== session.chatKey) {
      return 'Active WhatsApp chat changed during sending. Stopped immediately to prevent sending to the wrong chat.';
    }
    return null;
  }

  function recordSessionHistory(session) {
    const failedResources = session.items
      .filter((i) => i.status === 'failed' || i.status === 'uncertain')
      .map((i) => ({ label: i.label, filename: i.filename, status: i.status, error: i.error }));

    const confirmedCount = session.items.filter((i) =>
      ['sent_confirmed', 'delivered_confirmed', 'skipped_by_user'].includes(i.status)
    ).length;

    const entry = {
      id: session.sessionId,
      timestamp: Date.now(),
      packageId: session.packageId,
      packageName: session.packageName,
      chatTitle: session.chatTitle,
      totalAttachments: session.items.length,
      confirmedCount,
      status: session.state,
      failedResources,
    };

    chrome.runtime.sendMessage({ type: 'CNQS_RECORD_HISTORY', entry }).catch(() => {});
  }

  function render() {
    if (!activeSession) return;
    ns.progressPanel.renderSession(activeSession);
  }

  function isSessionBusy() {
    if (!activeSession) return false;
    return ['validating', 'running', 'paused', 'awaiting_confirmation'].includes(activeSession.state);
  }

  function buildSummary() {
    if (!activeSession) return null;
    const total = activeSession.items.length;
    const completed = activeSession.items.filter((i) =>
      ['sent_confirmed', 'delivered_confirmed', 'skipped_by_user'].includes(i.status)
    ).length;
    return {
      sessionId: activeSession.sessionId,
      packageId: activeSession.packageId,
      packageName: activeSession.packageName,
      chatKey: activeSession.chatKey,
      chatTitle: activeSession.chatTitle,
      state: activeSession.state,
      total,
      completed,
      pending: total - completed,
      percent: total > 0 ? Math.round((completed / total) * 100) : 0,
      currentIndex: activeSession.currentIndex,
      currentItem: activeSession.items[activeSession.currentIndex] || null,
      error: activeSession.error,
      items: activeSession.items.map((i) => ({ ...i })),
    };
  }

  function updatePanel() {
    if (!activeSession) return;
    ns.progressPanel.renderSession(buildSummary());
  }

  /**
   * Queue all PDFs in the package into WhatsApp Web's preview in exact order,
   * then click Send once to send all of them.
   */
  async function runLoop() {
    if (isLoopRunning || !activeSession) return;
    isLoopRunning = true;

    try {
      const settingsResp = await chrome.runtime.sendMessage({ type: 'CNQS_GET_SETTINGS' });
      const settings = settingsResp?.settings || { stepDelayMs: 400 };

      // 1. Upload / queue each PDF in exact manifest order into the preview
      for (let idx = 0; idx < activeSession.items.length; idx++) {
        if (activeSession.cancelRequested) {
          activeSession.state = 'cancelled';
          return;
        }

        if (activeSession.pauseRequested) {
          activeSession.state = 'paused';
          activeSession.pauseRequested = false;
          return;
        }

        const item = activeSession.items[idx];
        if (['sent_confirmed', 'delivered_confirmed', 'skipped_by_user'].includes(item.status)) {
          continue;
        }

        const chatErr = assertChatUnchanged(activeSession);
        if (chatErr) {
          activeSession.state = 'failed';
          activeSession.error = chatErr;
          return;
        }

        activeSession.currentIndex = idx;
        item.status = 'uploading';
        updatePanel();

        const fileResp = await chrome.runtime.sendMessage({
          type: 'CNQS_GET_PDF_FILE',
          resourceId: item.resourceId,
        });

        if (!fileResp?.ok || !fileResp.dataBase64) {
          item.status = 'failed';
          item.error = fileResp?.error || `Failed to read ${item.label} from library.`;
          activeSession.state = 'failed';
          activeSession.error = item.error;
          return;
        }

        const msgType = idx === 0 || !ns.dom.findPreviewSendButton()
          ? 'ATTACH_FIRST_PDF'
          : 'ADD_PDF_TO_PREVIEW';

        const attachResult = await callPageBridge(msgType, {
          filename: fileResp.filename,
          mimeType: fileResp.mimeType || 'application/pdf',
          dataBase64: fileResp.dataBase64,
        });

        if (!attachResult?.ok) {
          item.status = 'failed';
          item.error = attachResult?.error || `Could not attach "${fileResp.filename}".`;
          activeSession.state = 'failed';
          activeSession.error = item.error;
          return;
        }

        item.status = 'send_triggered';
        updatePanel();

        if (idx < activeSession.items.length - 1) {
          await sleep(Math.max(settings.stepDelayMs || 650, 650));
        }
      }

      if (activeSession.cancelRequested) {
        activeSession.state = 'cancelled';
        return;
      }

      if (activeSession.autoSend === false) {
        for (const item of activeSession.items) {
          if (item.status === 'send_triggered' || item.status === 'uploading') {
            item.status = 'sent_confirmed';
            item.error = null;
          }
        }
        activeSession.state = 'completed';
        return;
      }

      // 2. All PDFs are queued in preview — click the green Send button once!
      const sendRes = await callPageBridge('CLICK_PREVIEW_SEND', {}, 10000);
      if (!sendRes?.ok) {
        activeSession.state = 'failed';
        activeSession.error = sendRes?.error || 'Could not click WhatsApp preview Send button.';
        return;
      }

      for (const item of activeSession.items) {
        if (item.status === 'send_triggered' || item.status === 'uploading') {
          item.status = 'sent_confirmed';
          item.error = null;
        }
      }
      activeSession.state = 'completed';
    } finally {
      isLoopRunning = false;
      if (activeSession) {
        const finished = ['completed', 'failed', 'cancelled'].includes(activeSession.state);
        ns.composerButtons.setBusy(isSessionBusy());
        updatePanel();
        if (finished) {
          recordSessionHistory(activeSession);
        }
      }
    }
  }

  async function startPackageSend(packageId, { autoSend = true } = {}) {
    // 1. Duplicate-click / concurrent session protection
    if (!chrome.runtime?.id) {
      ns.progressPanel.showNotice({
        title: 'Tab Refresh Needed',
        message: 'CN QuickShare was reloaded. Please refresh this WhatsApp Web tab (F5) and try again.',
        type: 'warn',
      });
      return;
    }
    if (isSessionBusy()) {
      ns.progressPanel.showNotice({
        title: 'Sending Already In Progress',
        message: `A "${activeSession.packageName}" sending session is currently active. Please wait for it to finish or cancel it before starting another.`,
        type: 'warn',
      });
      return;
    }

    // 2. Validate WhatsApp Web & active chat
    if (!ns.dom.isChatComposerReady()) {
      ns.progressPanel.showNotice({
        title: 'No Active Chat Selected',
        message: 'Please open a learner WhatsApp chat before clicking a CN QuickShare package button.',
        type: 'error',
      });
      return;
    }

    const chatInfo = ns.dom.getActiveChatInfo();
    if (!chatInfo) {
      ns.progressPanel.showNotice({
        title: 'Chat Not Detected',
        message: 'Could not identify the active WhatsApp chat. Please make sure the chat is fully loaded.',
        type: 'error',
      });
      return;
    }

    // 3. Validate all required PDFs in IndexedDB BEFORE sending the first PDF
    ns.composerButtons.setBusy(true);
    let valResp;
    try {
      valResp = await chrome.runtime.sendMessage({
        type: 'CNQS_VALIDATE_PACKAGE',
        packageId,
      });
    } catch (err) {
      ns.composerButtons.setBusy(false);
      ns.progressPanel.showNotice({
        title: 'Extension Communication Error',
        message: err?.message || 'Could not reach CN QuickShare background service.',
        type: 'error',
      });
      return;
    }

    const validation = valResp?.validation;
    if (!validation || !validation.valid) {
      ns.composerButtons.setBusy(false);
      ns.progressPanel.showNotice({
        title: `Cannot Send ${validation?.packageName || packageId}`,
        message: validation?.error || 'One or more required PDFs are missing or invalid.',
        type: 'error',
        actionLabel: 'Open Resource Library',
        onAction: () => chrome.runtime.sendMessage({ type: 'CNQS_OPEN_DASHBOARD' }),
      });
      return;
    }

    // 4. Create new sending session & begin sequential delivery
    activeSession = {
      sessionId: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      packageId: validation.packageId,
      packageName: validation.packageName,
      autoSend,
      chatKey: chatInfo.chatKey,
      chatTitle: chatInfo.title,
      state: 'running',
      pauseRequested: false,
      cancelRequested: false,
      error: null,
      currentIndex: 0,
      items: validation.resolvedItems.map((item) => ({
        index: item.index,
        order: item.order,
        resourceId: item.resourceId,
        label: item.label,
        filename: item.filename,
        size: item.size,
        status: 'pending',
        error: null,
      })),
    };

    updatePanel();
    runLoop();
  }

  function pause() {
    if (!activeSession || activeSession.state !== 'running') return;
    activeSession.pauseRequested = true;
  }

  function resume() {
    if (!activeSession || activeSession.state !== 'paused') return;
    activeSession.state = 'running';
    activeSession.error = null;
    ns.composerButtons.setBusy(true);
    updatePanel();
    runLoop();
  }

  function cancel() {
    if (!activeSession || !isSessionBusy()) return;
    activeSession.cancelRequested = true;
    if (activeSession.state === 'paused' || activeSession.state === 'awaiting_confirmation') {
      activeSession.state = 'cancelled';
      ns.composerButtons.setBusy(false);
      updatePanel();
      recordSessionHistory(activeSession);
    }
  }

  function retryUncertain() {
    if (!activeSession || activeSession.state !== 'awaiting_confirmation') return;
    const item = activeSession.items.find((i) => i.status === 'uncertain');
    if (item) {
      item.status = 'pending';
      item.error = null;
    }
    activeSession.state = 'running';
    activeSession.error = null;
    ns.composerButtons.setBusy(true);
    updatePanel();
    runLoop();
  }

  function skipUncertain() {
    if (!activeSession || activeSession.state !== 'awaiting_confirmation') return;
    const item = activeSession.items.find((i) => i.status === 'uncertain');
    if (item) {
      item.status = 'skipped_by_user';
      item.error = null;
    }
    activeSession.state = 'running';
    activeSession.error = null;
    ns.composerButtons.setBusy(true);
    updatePanel();
    runLoop();
  }

  function retryFailed() {
    if (!activeSession || activeSession.state !== 'failed') return;
    for (const item of activeSession.items) {
      if (item.status === 'failed') {
        item.status = 'pending';
        item.error = null;
      }
    }
    activeSession.state = 'running';
    activeSession.error = null;
    ns.composerButtons.setBusy(true);
    updatePanel();
    runLoop();
  }

  function handleChatChange() {
    if (!activeSession || activeSession.state !== 'running') return;
    const err = assertChatUnchanged(activeSession);
    if (err) {
      activeSession.cancelRequested = true;
      activeSession.state = 'failed';
      activeSession.error = err;
      ns.composerButtons.setBusy(false);
      updatePanel();
    }
  }

  ns.sendingEngine = {
    startPackageSend,
    pause,
    resume,
    cancel,
    retryUncertain,
    skipUncertain,
    retryFailed,
    handleChatChange,
    isSessionBusy,
  };
})();
