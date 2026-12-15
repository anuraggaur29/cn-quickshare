import { ORDERED_PACKAGE_IDS, PACKAGE_MANIFESTS } from '../core/package-config.js';
import { getLibrarySnapshot, getSendingHistory } from '../core/resource-manager.js';

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

async function renderPopup() {
  const snapshot = await getLibrarySnapshot();
  const pill = document.getElementById('library-pill');
  pill.textContent = `${snapshot.filledSlots}/${snapshot.totalSlots} PDFs`;
  pill.className = `pill ${snapshot.filledSlots === snapshot.totalSlots ? 'pill-ok' : 'pill-warn'}`;

  const presentSet = new Set(snapshot.slots.filter((s) => s.present).map((s) => s.id));
  const pkgList = document.getElementById('package-list');
  pkgList.innerHTML = ORDERED_PACKAGE_IDS.map((pkgId) => {
    const manifest = PACKAGE_MANIFESTS[pkgId];
    const readyCount = manifest.resourceIds.filter((id) => presentSet.has(id)).length;
    const total = manifest.resourceIds.length;
    const isReady = readyCount === total;
    return `
      <div class="pkg-row">
        <div>
          <div class="pkg-name">${escapeHtml(manifest.name)}</div>
          <div class="pkg-meta">${readyCount} of ${total} PDFs uploaded</div>
        </div>
        <span class="pill ${isReady ? 'pill-ok' : 'pill-warn'}">${isReady ? 'Ready' : `Missing ${total - readyCount}`}</span>
      </div>
    `;
  }).join('');

  const history = await getSendingHistory();
  const historyEl = document.getElementById('recent-history');
  if (history.length === 0) {
    historyEl.innerHTML = '<p class="empty-note">No sends recorded yet.</p>';
  } else {
    historyEl.innerHTML = history
      .slice(0, 3)
      .map((h) => {
        const dt = new Date(h.timestamp).toLocaleString();
        const ok = h.status === 'completed';
        return `
          <div class="history-item">
            <div class="history-main">
              <div class="history-pkg">${escapeHtml(h.packageName)} &rarr; ${escapeHtml(h.chatTitle || 'Chat')}</div>
              <div class="history-sub">${escapeHtml(dt)} &middot; ${h.confirmedCount}/${h.totalAttachments} sent</div>
            </div>
            <span class="pill ${ok ? 'pill-ok' : 'pill-warn'}">${escapeHtml(h.status)}</span>
          </div>
        `;
      })
      .join('');
  }
}

document.getElementById('open-dashboard-btn').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

document.getElementById('open-whatsapp-btn').addEventListener('click', async () => {
  if (chrome.tabs) {
    chrome.tabs.create({ url: 'https://web.whatsapp.com/' });
  } else {
    window.open('https://web.whatsapp.com/', '_blank');
  }
});

renderPopup().catch((err) => {
  console.error('[CN QuickShare] Popup render error:', err);
});
