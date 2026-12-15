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

  function base64ToUint8Array(base64) {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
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
   * Upload and send a single PDF through WhatsApp Web's normal UI.
   * Returns { outcome: 'delivered_confirmed' | 'sent_confirmed' | 'uncertain' | 'failed', error?: string }
   */
  async function sendSinglePdf(session, item, settings) {
    const abortCheck = () => {
      if (session.cancelRequested) return 'Cancelled by user.';
      return assertChatUnchanged(session);
    };

    // 1. Fetch PDF binary from service worker (IndexedDB)
    item.status = 'uploading';
    updatePanel();

    const fileResp = await chrome.runtime.sendMessage({
      type: 'CNQS_GET_PDF_FILE',
      resourceId: item.resourceId,
    });

    if (!fileResp?.ok || !fileResp.dataBase64) {
      return {
        outcome: 'failed',
        error: fileResp?.error || `Failed to read ${item.label} from library.`,
      };
    }

    const abortAfterRead = abortCheck();
    if (abortAfterRead) return { outcome: 'failed', error: abortAfterRead };

    const bytes = base64ToUint8Array(fileResp.dataBase64);
    const pdfFile = new File([bytes], fileResp.filename, { type: 'application/pdf' });

    // 2. Snapshot outgoing messages BEFORE attaching/sending
    const beforeMsgs = ns.dom.getOutgoingMessages();
    const beforeCount = beforeMsgs.length;
    const beforeLastEl = beforeCount > 0 ? beforeMsgs[beforeCount - 1] : null;

    // 3. Attach PDF via <input type="file"> if mounted, otherwise via native Drag & Drop onto #main
    let fileInput = ns.dom.findDocumentFileInput();
    let openedAttachMenu = false;

    if (!fileInput) {
      const attachBtn = ns.dom.findAttachButton();
      if (attachBtn) {
        attachBtn.click();
        openedAttachMenu = true;
        fileInput = await waitForCondition(() => ns.dom.findDocumentFileInput(), {
          timeoutMs: 1200,
          intervalMs: 100,
          abortCheck,
        });
      }
    }

    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(pdfFile);

    if (fileInput) {
      // Inject File via DataTransfer into <input type="file"> and dispatch change event
      fileInput.files = dataTransfer.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      // Newer WhatsApp Web builds mount <input type="file"> only on Document click.
      // Close the attach menu if we opened it, then use WhatsApp Web's native Drag & Drop on #main.
      if (openedAttachMenu) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
        await sleep(150);
      }

      const dropTarget = ns.dom.findChatDropTarget() || document.querySelector('#main');
      if (!dropTarget) {
        return {
          outcome: 'failed',
          error: 'Could not locate WhatsApp Web document file input or chat drop target.',
        };
      }

      const dragInit = { bubbles: true, cancelable: true, dataTransfer };
      dropTarget.dispatchEvent(new DragEvent('dragenter', dragInit));
      await sleep(80);
      dropTarget.dispatchEvent(new DragEvent('dragover', dragInit));
      await sleep(80);
      dropTarget.dispatchEvent(new DragEvent('drop', dragInit));
    }

    // 5. Wait for Document Preview Send button to appear (do NOT touch caption!)
    const previewSendBtn = await waitForCondition(() => ns.dom.findPreviewSendButton(), {
      timeoutMs: 10000,
      intervalMs: 120,
      abortCheck,
    });

    if (!previewSendBtn) {
      return {
        outcome: 'failed',
        error: `WhatsApp document preview did not open for "${fileResp.filename}".`,
      };
    }

    // Small settle delay so WhatsApp finishes binding the attachment preview
    await sleep(300);

    const abortBeforeClick = abortCheck();
    if (abortBeforeClick) return { outcome: 'failed', error: abortBeforeClick };

    // 6. Click Send in the preview overlay
    item.status = 'send_triggered';
    updatePanel();
    previewSendBtn.click();

    // 7. Wait for preview overlay to close
    const previewClosed = await waitForCondition(() => !ns.dom.findPreviewSendButton(), {
      timeoutMs: 8000,
      intervalMs: 120,
      abortCheck,
    });

    if (!previewClosed) {
      return {
        outcome: 'uncertain',
        error: `Clicked Send for "${fileResp.filename}", but preview did not close as expected.`,
      };
    }

    // 8. Wait for new outgoing message bubble & delivery check icon
    const confirmTimeoutMs = settings?.confirmTimeoutMs || 15000;
    const confirmStart = Date.now();
    let newMsgEl = null;
    let observedStatus = 'unknown';

    while (Date.now() - confirmStart < confirmTimeoutMs) {
      const abortMsg = abortCheck();
      if (abortMsg) {
        return { outcome: 'uncertain', error: abortMsg };
      }

      const currentMsgs = ns.dom.getOutgoingMessages();
      if (currentMsgs.length > beforeCount) {
        newMsgEl = currentMsgs[currentMsgs.length - 1];
      } else if (currentMsgs.length > 0 && currentMsgs[currentMsgs.length - 1] !== beforeLastEl) {
        newMsgEl = currentMsgs[currentMsgs.length - 1];
      }

      if (newMsgEl) {
        observedStatus = ns.dom.inspectMessageDeliveryStatus(newMsgEl);
        if (observedStatus === 'delivered_confirmed' || observedStatus === 'sent_confirmed') {
          return { outcome: observedStatus };
        }
      }

      await sleep(200);
    }

    // Timed out waiting for check mark: be honest and report 'uncertain'
    return {
      outcome: 'uncertain',
      error: newMsgEl
        ? `Message bubble appeared for "${fileResp.filename}" (status: ${observedStatus}), but server send confirmation (check mark) was not observed within ${Math.round(confirmTimeoutMs / 1000)}s.`
        : `Send was triggered for "${fileResp.filename}", but could not confirm delivery in chat.`,
    };
  }

  async function runLoop() {
    if (isLoopRunning || !activeSession) return;
    isLoopRunning = true;

    try {
      const settingsResp = await chrome.runtime.sendMessage({ type: 'CNQS_GET_SETTINGS' });
      const settings = settingsResp?.settings || { stepDelayMs: 750, confirmTimeoutMs: 15000 };

      while (activeSession && activeSession.state === 'running') {
        if (activeSession.cancelRequested) {
          activeSession.state = 'cancelled';
          break;
        }

        if (activeSession.pauseRequested) {
          activeSession.state = 'paused';
          activeSession.pauseRequested = false;
          break;
        }

        const nextIdx = activeSession.items.findIndex(
          (i) => !['sent_confirmed', 'delivered_confirmed', 'skipped_by_user'].includes(i.status)
        );

        if (nextIdx === -1) {
          activeSession.state = 'completed';
          break;
        }

        const chatErr = assertChatUnchanged(activeSession);
        if (chatErr) {
          activeSession.state = 'failed';
          activeSession.error = chatErr;
          break;
        }

        activeSession.currentIndex = nextIdx;
        const item = activeSession.items[nextIdx];
        updatePanel();

        let result;
        try {
          result = await sendSinglePdf(activeSession, item, settings);
        } catch (err) {
          result = {
            outcome: item.status === 'send_triggered' ? 'uncertain' : 'failed',
            error: err?.message || 'Unexpected error during send.',
          };
        }

        if (activeSession.cancelRequested) {
          item.status = item.status === 'send_triggered' ? 'uncertain' : 'pending';
          activeSession.state = 'cancelled';
          break;
        }

        if (result.outcome === 'delivered_confirmed' || result.outcome === 'sent_confirmed') {
          item.status = result.outcome;
          item.error = null;
          updatePanel();
        } else if (result.outcome === 'uncertain') {
          item.status = 'uncertain';
          item.error = result.error;
          activeSession.state = 'awaiting_confirmation';
          activeSession.error = result.error;
          break;
        } else {
          item.status = 'failed';
          item.error = result.error;
          activeSession.state = 'failed';
          activeSession.error = result.error;
          break;
        }

        // Check pause/cancel before cooldown
        if (activeSession.pauseRequested) {
          activeSession.state = 'paused';
          activeSession.pauseRequested = false;
          break;
        }

        // Cooldown between sequential PDFs
        const hasMore = activeSession.items.some(
          (i) => !['sent_confirmed', 'delivered_confirmed', 'skipped_by_user'].includes(i.status)
        );
        if (hasMore) {
          await sleep(settings.stepDelayMs || 750);
        }
      }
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

  async function startPackageSend(packageId) {
    // 1. Duplicate-click / concurrent session protection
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
