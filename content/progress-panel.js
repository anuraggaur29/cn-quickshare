/**
 * Compact, non-intrusive floating progress panel for WhatsApp Web.
 * Displays real-time sending progress, completed/pending items, errors,
 * pause/resume/cancel controls, and explicit confirmation for uncertain sends.
 */
(function () {
  const ns = (window.CNQuickShare = window.CNQuickShare || {});

  const PANEL_ID = 'cnqs-progress-panel';
  let callbacks = {
    onPause: null,
    onResume: null,
    onCancel: null,
    onRetryUncertain: null,
    onSkipUncertain: null,
    onRetryFailed: null,
    onDismiss: null,
  };

  function setCallbacks(next) {
    callbacks = { ...callbacks, ...next };
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str ?? '';
    return div.innerHTML;
  }

  function statusBadgeLabel(status) {
    switch (status) {
      case 'delivered_confirmed':
        return { text: 'Delivered', cls: 'ok' };
      case 'sent_confirmed':
        return { text: 'Sent', cls: 'ok' };
      case 'uploading':
        return { text: 'Uploading...', cls: 'active' };
      case 'send_triggered':
        return { text: 'Confirming...', cls: 'active' };
      case 'uncertain':
        return { text: 'Uncertain', cls: 'warn' };
      case 'failed':
        return { text: 'Failed', cls: 'err' };
      case 'skipped_by_user':
        return { text: 'Marked Sent', cls: 'ok' };
      default:
        return { text: 'Pending', cls: 'muted' };
    }
  }

  function ensurePanel() {
    let panel = document.getElementById(PANEL_ID);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = PANEL_ID;
      panel.className = 'cnqs-panel';
      document.body.appendChild(panel);
    }
    return panel;
  }

  function hide() {
    const panel = document.getElementById(PANEL_ID);
    if (panel) panel.remove();
  }

  function showNotice({ title, message, type = 'error', actionLabel, onAction }) {
    const panel = ensurePanel();
    panel.innerHTML = `
      <div class="cnqs-panel-header">
        <div>
          <div class="cnqs-panel-kicker">CN QUICKSHARE</div>
          <div class="cnqs-panel-title">${escapeHtml(title)}</div>
        </div>
        <button type="button" class="cnqs-icon-close" data-action="dismiss" title="Close">&times;</button>
      </div>
      <div class="cnqs-alert cnqs-alert-${escapeHtml(type)}">${escapeHtml(message)}</div>
      <div class="cnqs-panel-actions">
        ${actionLabel ? `<button type="button" class="cnqs-btn cnqs-btn-primary" data-action="custom">${escapeHtml(actionLabel)}</button>` : ''}
        <button type="button" class="cnqs-btn cnqs-btn-secondary" data-action="dismiss">Close</button>
      </div>
    `;

    panel.querySelector('[data-action="dismiss"]')?.addEventListener('click', () => {
      hide();
      callbacks.onDismiss?.();
    });
    panel.querySelector('[data-action="custom"]')?.addEventListener('click', () => {
      onAction?.();
    });
  }

  function renderSession(summary) {
    if (!summary) return;
    const panel = ensurePanel();

    const isRunning = summary.state === 'running';
    const isPaused = summary.state === 'paused';
    const isAwaiting = summary.state === 'awaiting_confirmation';
    const isFinished = ['completed', 'failed', 'cancelled'].includes(summary.state);

    let statusText = 'Preparing...';
    if (isRunning) {
      const cur = summary.currentItem;
      statusText = cur ? `Sending ${cur.order}/${summary.total}: ${cur.label}` : 'Sending...';
    } else if (isPaused) {
      statusText = 'Paused. Ready to resume from next unconfirmed PDF.';
    } else if (isAwaiting) {
      statusText = 'Confirmation required: previous PDF delivery is uncertain.';
    } else if (summary.state === 'completed') {
      statusText = `${summary.packageName} queued in exact order (${summary.completed}/${summary.total} PDFs). Click WhatsApp's green Send button to send.`;
    } else if (summary.state === 'cancelled') {
      statusText = `Cancelled. ${summary.completed}/${summary.total} attachments were confirmed sent.`;
    } else if (summary.state === 'failed') {
      statusText = summary.error || 'Sending stopped due to an error.';
    }

    const completedItems = summary.items.filter((i) =>
      ['sent_confirmed', 'delivered_confirmed', 'skipped_by_user'].includes(i.status)
    );
    const pendingItems = summary.items.filter(
      (i) => !['sent_confirmed', 'delivered_confirmed', 'skipped_by_user'].includes(i.status)
    );

    const uncertainItem = summary.items.find((i) => i.status === 'uncertain');
    const failedItem = summary.items.find((i) => i.status === 'failed');

    const renderList = (items) =>
      items
        .map((item) => {
          const badge = statusBadgeLabel(item.status);
          return `<li class="cnqs-item">
            <span class="cnqs-item-name" title="${escapeHtml(item.filename)}">${item.order}. ${escapeHtml(item.label)}</span>
            <span class="cnqs-badge cnqs-badge-${badge.cls}">${badge.text}</span>
          </li>`;
        })
        .join('');

    panel.innerHTML = `
      <div class="cnqs-panel-header">
        <div>
          <div class="cnqs-panel-kicker">CN QUICKSHARE</div>
          <div class="cnqs-panel-title">Sending ${escapeHtml(summary.packageName)}</div>
          <div class="cnqs-panel-sub">To: ${escapeHtml(summary.chatTitle)}</div>
        </div>
        ${isFinished ? '<button type="button" class="cnqs-icon-close" data-action="dismiss" title="Close">&times;</button>' : ''}
      </div>

      <div class="cnqs-progress-meta">
        <span><strong>${summary.completed} / ${summary.total}</strong> PDFs sent</span>
        <span>${summary.percent}%</span>
      </div>
      <div class="cnqs-progress-track">
        <div class="cnqs-progress-fill ${summary.state === 'failed' ? 'is-error' : ''}" style="width: ${summary.percent}%"></div>
      </div>

      <div class="cnqs-status-line ${summary.state === 'completed' ? 'is-success' : summary.state === 'failed' ? 'is-error' : ''}">
        ${escapeHtml(statusText)}
      </div>

      ${
        isAwaiting && uncertainItem
          ? `<div class="cnqs-alert cnqs-alert-warn">
              <strong>Uncertain status:</strong> "${escapeHtml(uncertainItem.filename)}" was submitted, but WhatsApp confirmation was not detected. Check the chat before retrying so you don't send a duplicate.
            </div>`
          : ''
      }

      ${
        summary.state === 'failed' && summary.error
          ? `<div class="cnqs-alert cnqs-alert-error">${escapeHtml(summary.error)}</div>`
          : ''
      }

      <div class="cnqs-lists">
        ${
          completedItems.length > 0
            ? `<div class="cnqs-list-section">
                <div class="cnqs-list-heading">Completed (${completedItems.length})</div>
                <ul class="cnqs-item-list">${renderList(completedItems)}</ul>
              </div>`
            : ''
        }
        ${
          pendingItems.length > 0
            ? `<div class="cnqs-list-section">
                <div class="cnqs-list-heading">Pending (${pendingItems.length})</div>
                <ul class="cnqs-item-list">${renderList(pendingItems)}</ul>
              </div>`
            : ''
        }
      </div>

      <div class="cnqs-panel-actions">
        ${isRunning ? '<button type="button" class="cnqs-btn cnqs-btn-secondary" data-action="pause">Pause</button>' : ''}
        ${isPaused ? '<button type="button" class="cnqs-btn cnqs-btn-primary" data-action="resume">Resume</button>' : ''}
        ${
          isAwaiting && uncertainItem
            ? `<button type="button" class="cnqs-btn cnqs-btn-primary" data-action="retry-uncertain">Retry PDF</button>
               <button type="button" class="cnqs-btn cnqs-btn-secondary" data-action="skip-uncertain">Already Sent — Continue</button>`
            : ''
        }
        ${
          summary.state === 'failed' && failedItem
            ? '<button type="button" class="cnqs-btn cnqs-btn-primary" data-action="retry-failed">Retry from Failed</button>'
            : ''
        }
        ${!isFinished ? '<button type="button" class="cnqs-btn cnqs-btn-danger" data-action="cancel">Cancel</button>' : ''}
        ${isFinished ? '<button type="button" class="cnqs-btn cnqs-btn-secondary" data-action="dismiss">Close</button>' : ''}
      </div>
    `;

    panel.querySelector('[data-action="pause"]')?.addEventListener('click', () => callbacks.onPause?.());
    panel.querySelector('[data-action="resume"]')?.addEventListener('click', () => callbacks.onResume?.());
    panel.querySelector('[data-action="cancel"]')?.addEventListener('click', () => callbacks.onCancel?.());
    panel
      .querySelector('[data-action="retry-uncertain"]')
      ?.addEventListener('click', () => callbacks.onRetryUncertain?.());
    panel
      .querySelector('[data-action="skip-uncertain"]')
      ?.addEventListener('click', () => callbacks.onSkipUncertain?.());
    panel
      .querySelector('[data-action="retry-failed"]')
      ?.addEventListener('click', () => callbacks.onRetryFailed?.());
    panel.querySelectorAll('[data-action="dismiss"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        hide();
        callbacks.onDismiss?.();
      });
    });
  }

  ns.progressPanel = {
    setCallbacks,
    renderSession,
    showNotice,
    hide,
  };
})();
