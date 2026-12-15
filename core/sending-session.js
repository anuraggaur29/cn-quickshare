/**
 * Sending Session state machine.
 * Tracks per-item delivery state, pause/resume/cancel, duplicate-send protection,
 * and explicit confirmation for uncertain deliveries.
 */

export const SESSION_STATES = Object.freeze({
  IDLE: 'idle',
  VALIDATING: 'validating',
  RUNNING: 'running',
  PAUSED: 'paused',
  AWAITING_CONFIRMATION: 'awaiting_confirmation',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
});

export const ITEM_STATES = Object.freeze({
  PENDING: 'pending',
  UPLOADING: 'uploading',
  SEND_TRIGGERED: 'send_triggered',
  SENT_CONFIRMED: 'sent_confirmed',
  DELIVERED_CONFIRMED: 'delivered_confirmed',
  UNCERTAIN: 'uncertain',
  FAILED: 'failed',
  SKIPPED_BY_USER: 'skipped_by_user',
});

export function isConfirmedSent(itemState) {
  return (
    itemState === ITEM_STATES.SENT_CONFIRMED ||
    itemState === ITEM_STATES.DELIVERED_CONFIRMED ||
    itemState === ITEM_STATES.SKIPPED_BY_USER
  );
}

export function isActiveSessionState(state) {
  return (
    state === SESSION_STATES.VALIDATING ||
    state === SESSION_STATES.RUNNING ||
    state === SESSION_STATES.PAUSED ||
    state === SESSION_STATES.AWAITING_CONFIRMATION
  );
}

export class SendingSession {
  constructor({ packageId, packageName, chatKey, chatTitle, items }) {
    this.sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.packageId = packageId;
    this.packageName = packageName;
    this.chatKey = chatKey;
    this.chatTitle = chatTitle || 'Active Chat';
    this.state = SESSION_STATES.RUNNING;
    this.startedAt = Date.now();
    this.finishedAt = null;
    this.pauseRequested = false;
    this.cancelRequested = false;
    this.error = null;
    this.currentIndex = 0;

    this.items = items.map((item, idx) => ({
      index: idx,
      order: idx + 1,
      resourceId: item.resourceId,
      label: item.label,
      filename: item.filename,
      size: item.size,
      status: ITEM_STATES.PENDING,
      error: null,
      detail: null,
    }));
  }

  getNextUnconfirmedIndex() {
    return this.items.findIndex((item) => !isConfirmedSent(item.status));
  }

  getCompletedCount() {
    return this.items.filter((item) => isConfirmedSent(item.status)).length;
  }

  getPendingItems() {
    return this.items.filter((item) => !isConfirmedSent(item.status));
  }

  getCompletedItems() {
    return this.items.filter((item) => isConfirmedSent(item.status));
  }

  getSummary() {
    const total = this.items.length;
    const completed = this.getCompletedCount();
    const uncertainCount = this.items.filter((i) => i.status === ITEM_STATES.UNCERTAIN).length;
    const failedCount = this.items.filter((i) => i.status === ITEM_STATES.FAILED).length;
    const currentItem = this.items[this.currentIndex] || null;

    return {
      sessionId: this.sessionId,
      packageId: this.packageId,
      packageName: this.packageName,
      chatKey: this.chatKey,
      chatTitle: this.chatTitle,
      state: this.state,
      total,
      completed,
      pending: total - completed,
      uncertainCount,
      failedCount,
      percent: total > 0 ? Math.round((completed / total) * 100) : 0,
      currentIndex: this.currentIndex,
      currentItem,
      error: this.error,
      items: this.items.map((i) => ({ ...i })),
    };
  }
}
