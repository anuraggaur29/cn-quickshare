import {
  ALL_RESOURCE_IDS,
  PACKAGE_MANIFESTS,
  RESOURCE_DEFINITIONS,
} from '../core/package-config.js';
import { deletePdfRecord } from '../core/database.js';
import {
  analyzeBulkUpload,
  assignPdfToSlot,
  clearSendingHistory,
  deleteCustomPackage,
  exportBackup,
  getCustomPackages,
  getLibrarySnapshot,
  getSendingHistory,
  getSettings,
  importBackup,
  saveCustomPackage,
  saveSettings,
  uploadForResourceSlot,
  uploadUnassignedPdf,
  validateBackupPayload,
} from '../core/resource-manager.js';
import { getAllPackageSummaries } from '../core/sequence-engine.js';

let currentSnapshot = null;
let pendingSlotTargetId = null;
let customDraftIds = [];

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function categoryBadgeClass(category) {
  switch (category) {
    case 'Shared FSD':
      return 'badge-shared';
    case 'FSD MERN':
      return 'badge-mern';
    case 'FSD SpringBOOT':
      return 'badge-sb';
    case 'Data Analytics':
      return 'badge-da';
    case 'Data Science':
      return 'badge-da';
    case 'Gen AI':
      return 'badge-shared';
    case 'GenAI Job Bootcamp':
      return 'badge-sb';
    default:
      return '';
  }
}

// Tabs navigation
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`)?.classList.add('active');
  });
});

async function refreshAll() {
  currentSnapshot = await getLibrarySnapshot();
  renderStats();
  renderResourceTable();
  renderUnassigned();
  await renderPackageManager();
  await renderHistory();
  await renderSettings();
}

function renderStats() {
  const pill = document.getElementById('stat-slots');
  pill.textContent = `${currentSnapshot.filledSlots} / ${currentSnapshot.totalSlots} Resources Ready`;
  pill.classList.toggle('is-ready', currentSnapshot.filledSlots === currentSnapshot.totalSlots);
}

function renderResourceTable() {
  const search = document.getElementById('search-input').value.trim().toLowerCase();
  const category = document.getElementById('category-filter').value;
  const tbody = document.getElementById('resource-tbody');

  const filtered = currentSnapshot.slots.filter((slot) => {
    if (category !== 'all' && slot.category !== category) return false;
    if (!search) return true;
    const matchLabel = slot.label.toLowerCase().includes(search);
    const matchFile = slot.file?.filename?.toLowerCase().includes(search);
    return matchLabel || matchFile;
  });

  tbody.innerHTML = filtered
    .map((slot) => {
      const pkgLabels = slot.packages.map((pid) => PACKAGE_MANIFESTS[pid]?.name || pid).join(', ');
      const scopeText = slot.shared ? `${slot.category} (Shared)` : `${slot.category} (Specific)`;
      const fileCell = slot.present
        ? `<div class="filename-cell" title="${escapeHtml(slot.file.filename)}">${escapeHtml(slot.file.filename)}</div>`
        : `<span class="badge badge-missing">Missing</span>`;
      const sizeCell = slot.present ? formatBytes(slot.file.size) : '—';
      const dateCell = slot.present ? new Date(slot.file.uploadedAt).toLocaleDateString() : '—';

      return `
        <tr>
          <td><strong>${escapeHtml(slot.label)}</strong></td>
          <td><span class="badge ${categoryBadgeClass(slot.category)}">${escapeHtml(scopeText)}</span></td>
          <td>${escapeHtml(pkgLabels)}</td>
          <td>${fileCell}</td>
          <td>${sizeCell}</td>
          <td>${dateCell}</td>
          <td class="col-actions">
            <div class="cell-actions">
              <button type="button" class="btn btn-sm ${slot.present ? 'btn-secondary' : 'btn-primary'}" data-upload-slot="${slot.id}">
                ${slot.present ? 'Replace' : 'Upload'}
              </button>
              ${
                slot.present
                  ? `<button type="button" class="btn btn-sm btn-danger" data-delete-key="${slot.file.storageKey}">Delete</button>`
                  : ''
              }
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-upload-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pendingSlotTargetId = btn.dataset.uploadSlot;
      document.getElementById('slot-file-input').value = '';
      document.getElementById('slot-file-input').click();
    });
  });

  tbody.querySelectorAll('[data-delete-key]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await deletePdfRecord(btn.dataset.deleteKey);
      await refreshAll();
    });
  });
}

function renderUnassigned() {
  const section = document.getElementById('unassigned-section');
  const list = document.getElementById('unassigned-list');
  const items = currentSnapshot.unassigned;

  if (!items || items.length === 0) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  const slotOptions = ALL_RESOURCE_IDS.map(
    (id) => `<option value="${id}">${escapeHtml(RESOURCE_DEFINITIONS[id].label)}</option>`
  ).join('');

  list.innerHTML = items
    .map(
      (item) => `
      <div class="unassigned-row">
        <div>
          <strong>${escapeHtml(item.filename)}</strong>
          <span style="color:#64748b; margin-left:8px;">${formatBytes(item.size)}</span>
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          <select class="select-input" data-assign-select="${item.storageKey}">
            <option value="">Assign to resource slot...</option>
            ${slotOptions}
          </select>
          <button type="button" class="btn btn-sm btn-primary" data-assign-btn="${item.storageKey}">Assign</button>
          <button type="button" class="btn btn-sm btn-danger" data-delete-unassigned="${item.storageKey}">Delete</button>
        </div>
      </div>
    `
    )
    .join('');

  list.querySelectorAll('[data-assign-btn]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.assignBtn;
      const select = list.querySelector(`[data-assign-select="${key}"]`);
      const targetId = select?.value;
      if (!targetId) return;
      await assignPdfToSlot(key, targetId);
      await refreshAll();
    });
  });

  list.querySelectorAll('[data-delete-unassigned]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await deletePdfRecord(btn.dataset.deleteUnassigned);
      await refreshAll();
    });
  });
}

async function renderPackageManager() {
  const grid = document.getElementById('packages-grid');
  const slotMap = new Map(currentSnapshot.slots.map((s) => [s.id, s]));
  const unassignedMap = new Map(currentSnapshot.unassigned.map((u) => [u.storageKey, u]));
  const summaries = getAllPackageSummaries();

  grid.innerHTML = summaries
    .map((pkg) => {
      const readyCount = pkg.sequence.filter((item) => slotMap.get(item.resourceId)?.present).length;
      const allReady = readyCount === pkg.count;
      const rows = pkg.sequence
        .map((item) => {
          const slot = slotMap.get(item.resourceId);
          const ok = slot?.present;
          return `
            <li>
              <span title="${escapeHtml(slot?.file?.filename || 'Not uploaded')}">
                <strong>${item.order}.</strong> ${escapeHtml(item.label)}
              </span>
              <span class="badge ${ok ? 'badge-ok' : 'badge-missing'}">${ok ? 'Ready' : 'Missing'}</span>
            </li>
          `;
        })
        .join('');

      return `
        <div class="package-card">
          <div class="package-card-header">
            <div>
              <h3 class="card-title">${escapeHtml(pkg.name)}</h3>
              <span class="card-desc">${pkg.count} PDFs in fixed sequence</span>
            </div>
            <span class="badge ${allReady ? 'badge-ok' : 'badge-warn'}">${readyCount}/${pkg.count} Ready</span>
          </div>
          <ol class="package-seq">${rows}</ol>
        </div>
      `;
    })
    .join('');

  // Populate custom PDF selector with all available slots + unassigned PDFs
  const pdfSelect = document.getElementById('custom-pdf-select');
  if (pdfSelect) {
    const slotOpts = currentSnapshot.slots.map(
      (s) =>
        `<option value="${s.id}">${escapeHtml(s.label)}${s.present ? '' : ' (Missing)'}</option>`
    );
    const unassignedOpts = currentSnapshot.unassigned.map(
      (u) => `<option value="${u.storageKey}">[Unassigned] ${escapeHtml(u.filename)}</option>`
    );
    pdfSelect.innerHTML = [...slotOpts, ...unassignedOpts].join('');
  }

  renderCustomDraftList(slotMap, unassignedMap);

  // Render saved custom packages
  const customList = await getCustomPackages();
  const customContainer = document.getElementById('custom-packages-list');
  if (customContainer) {
    customContainer.innerHTML = customList
      .map((cpkg) => {
        const rows = cpkg.resourceIds
          .map((rid, idx) => {
            const label = slotMap.get(rid)?.label || unassignedMap.get(rid)?.filename || rid;
            const present = Boolean(slotMap.get(rid)?.present || unassignedMap.has(rid));
            return `
              <li>
                <span><strong>${idx + 1}.</strong> ${escapeHtml(label)}</span>
                <span class="badge ${present ? 'badge-ok' : 'badge-missing'}">${present ? 'Ready' : 'Missing'}</span>
              </li>
            `;
          })
          .join('');
        return `
          <div class="package-card">
            <div class="package-card-header">
              <div>
                <h3 class="card-title">${escapeHtml(cpkg.name)}</h3>
                <span class="card-desc">${cpkg.resourceIds.length} PDFs (Custom Order)</span>
              </div>
              <button type="button" class="btn btn-sm btn-danger" data-delete-custom="${cpkg.id}">Delete</button>
            </div>
            <ol class="package-seq">${rows}</ol>
          </div>
        `;
      })
      .join('');

    customContainer.querySelectorAll('[data-delete-custom]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await deleteCustomPackage(btn.dataset.deleteCustom);
        await renderPackageManager();
      });
    });
  }
}

function renderCustomDraftList(slotMap, unassignedMap) {
  const listEl = document.getElementById('custom-draft-list');
  if (!listEl) return;
  if (customDraftIds.length === 0) {
    listEl.innerHTML = '<li style="color:#64748b;">No PDFs added yet. Pick a PDF above and click "Add PDF to Order".</li>';
    return;
  }

  listEl.innerHTML = customDraftIds
    .map((rid, idx) => {
      const label = slotMap.get(rid)?.label || unassignedMap.get(rid)?.filename || rid;
      return `
        <li>
          <span><strong>${idx + 1}.</strong> ${escapeHtml(label)}</span>
          <div style="display:flex;gap:4px;">
            <button type="button" class="btn btn-sm btn-secondary" data-draft-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="btn btn-sm btn-secondary" data-draft-down="${idx}" ${idx === customDraftIds.length - 1 ? 'disabled' : ''}>↓</button>
            <button type="button" class="btn btn-sm btn-danger" data-draft-del="${idx}">×</button>
          </div>
        </li>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-draft-up]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.draftUp);
      if (i > 0) {
        [customDraftIds[i - 1], customDraftIds[i]] = [customDraftIds[i], customDraftIds[i - 1]];
        renderCustomDraftList(slotMap, unassignedMap);
      }
    });
  });

  listEl.querySelectorAll('[data-draft-down]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.draftDown);
      if (i < customDraftIds.length - 1) {
        [customDraftIds[i], customDraftIds[i + 1]] = [customDraftIds[i + 1], customDraftIds[i]];
        renderCustomDraftList(slotMap, unassignedMap);
      }
    });
  });

  listEl.querySelectorAll('[data-draft-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.draftDel);
      customDraftIds.splice(i, 1);
      renderCustomDraftList(slotMap, unassignedMap);
    });
  });
}

async function renderHistory() {
  const history = await getSendingHistory();
  const tbody = document.getElementById('history-tbody');
  if (history.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="color:#64748b;">No sending history recorded yet.</td></tr>';
    return;
  }

  tbody.innerHTML = history
    .map((h) => {
      const issues =
        h.failedResources && h.failedResources.length > 0
          ? h.failedResources.map((f) => `${f.label} (${f.status})`).join(', ')
          : 'None';
      const badgeCls = h.status === 'completed' ? 'badge-ok' : 'badge-warn';
      return `
        <tr>
          <td>${escapeHtml(new Date(h.timestamp).toLocaleString())}</td>
          <td><strong>${escapeHtml(h.packageName)}</strong></td>
          <td>${escapeHtml(h.chatTitle || '—')}</td>
          <td>${h.confirmedCount} / ${h.totalAttachments}</td>
          <td><span class="badge ${badgeCls}">${escapeHtml(h.status)}</span></td>
          <td>${escapeHtml(issues)}</td>
        </tr>
      `;
    })
    .join('');
}

async function renderSettings() {
  const settings = await getSettings();
  document.getElementById('setting-counselor-name').value = settings.counselorName || '';
  document.getElementById('setting-counselor-role').value = settings.counselorRole || '';
  document.getElementById('setting-learner-mode').value = settings.learnerNameMode || 'first';
  document.getElementById('setting-intro-template').value = settings.introTemplate || '';
  document.getElementById('setting-delay').value = settings.stepDelayMs;
  document.getElementById('setting-timeout').value = settings.confirmTimeoutMs;
}

// Single-slot upload/replace
document.getElementById('slot-file-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file || !pendingSlotTargetId) return;
  try {
    await uploadForResourceSlot(pendingSlotTargetId, file);
    pendingSlotTargetId = null;
    await refreshAll();
  } catch (err) {
    alert(err.message);
  }
});

// Bulk upload & conflict resolution
async function handleBulkFiles(fileList) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return;

  const analysis = await analyzeBulkUpload(files);

  // Auto-commit unambiguous new matches
  for (const item of analysis.readyToAssign) {
    await uploadForResourceSlot(item.resourceId, item.file);
  }

  // Store unrecognized files as unassigned (never sent automatically)
  for (const item of analysis.unrecognizedFiles) {
    await uploadUnassignedPdf(item.file);
  }

  renderConflictBanner(analysis);
  await refreshAll();
}

function renderConflictBanner(analysis) {
  const banner = document.getElementById('conflict-banner');
  const hasIssues =
    analysis.duplicateConflicts.length > 0 ||
    analysis.existingConflicts.length > 0 ||
    analysis.ambiguousFiles.length > 0 ||
    analysis.invalidFiles.length > 0;

  if (!hasIssues) {
    banner.classList.add('hidden');
    banner.innerHTML = '';
    return;
  }

  banner.classList.remove('hidden');
  let html = '<strong>Upload Review Required:</strong>';

  for (const err of analysis.invalidFiles) {
    html += `<div class="conflict-item"><span>Invalid file <strong>${escapeHtml(err.filename)}</strong>: ${escapeHtml(err.reason)}</span></div>`;
  }

  analysis.duplicateConflicts.forEach((conf, idx) => {
    const opts = conf.files
      .map((f, fIdx) => `<option value="${fIdx}">${escapeHtml(f.name)} (${formatBytes(f.size)})</option>`)
      .join('');
    html += `
      <div class="conflict-item" data-dup-idx="${idx}">
        <span>Multiple files matched <strong>${escapeHtml(conf.label)}</strong>. Choose which one to use:</span>
        <div style="display:flex; gap:6px; align-items:center;">
          <select class="select-input" data-dup-select="${idx}">${opts}</select>
          <button type="button" class="btn btn-sm btn-primary" data-resolve-dup="${idx}">Use Selected</button>
        </div>
      </div>
    `;
  });

  analysis.existingConflicts.forEach((conf, idx) => {
    html += `
      <div class="conflict-item" data-exist-idx="${idx}">
        <span><strong>${escapeHtml(conf.label)}</strong> already has "${escapeHtml(conf.existingFilename)}". Replace with "${escapeHtml(conf.newFile.name)}"?</span>
        <div style="display:flex; gap:6px;">
          <button type="button" class="btn btn-sm btn-primary" data-resolve-exist="${idx}">Replace</button>
          <button type="button" class="btn btn-sm btn-secondary" data-skip-exist="${idx}">Keep Existing</button>
        </div>
      </div>
    `;
  });

  banner.innerHTML = html;

  banner.querySelectorAll('[data-resolve-dup]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.resolveDup);
      const conf = analysis.duplicateConflicts[idx];
      const selIdx = Number(banner.querySelector(`[data-dup-select="${idx}"]`).value);
      const chosen = conf.files[selIdx];
      await uploadForResourceSlot(conf.resourceId, chosen);
      banner.querySelector(`[data-dup-idx="${idx}"]`)?.remove();
      if (!banner.querySelector('.conflict-item')) banner.classList.add('hidden');
      await refreshAll();
    });
  });

  banner.querySelectorAll('[data-resolve-exist]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.resolveExist);
      const conf = analysis.existingConflicts[idx];
      await uploadForResourceSlot(conf.resourceId, conf.newFile);
      banner.querySelector(`[data-exist-idx="${idx}"]`)?.remove();
      if (!banner.querySelector('.conflict-item')) banner.classList.add('hidden');
      await refreshAll();
    });
  });

  banner.querySelectorAll('[data-skip-exist]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.skipExist);
      banner.querySelector(`[data-exist-idx="${idx}"]`)?.remove();
      if (!banner.querySelector('.conflict-item')) banner.classList.add('hidden');
    });
  });
}

document.getElementById('bulk-upload-btn').addEventListener('click', () => {
  const inp = document.getElementById('bulk-file-input');
  inp.value = '';
  inp.click();
});

document.getElementById('bulk-file-input').addEventListener('change', (e) => {
  handleBulkFiles(e.target.files);
});

const dropzone = document.getElementById('dropzone');
dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('dragover');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  handleBulkFiles(e.dataTransfer.files);
});

document.getElementById('search-input').addEventListener('input', renderResourceTable);
document.getElementById('category-filter').addEventListener('change', renderResourceTable);

document.getElementById('clear-history-btn').addEventListener('click', async () => {
  await clearSendingHistory();
  await renderHistory();
});

// Backup & Restore
document.getElementById('export-backup-btn').addEventListener('click', async () => {
  const statusEl = document.getElementById('backup-status');
  try {
    const backup = await exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cn-quickshare-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    statusEl.textContent = `Exported ${backup.pdfs.length} PDF(s) successfully.`;
    statusEl.classList.remove('hidden');
  } catch (err) {
    statusEl.textContent = `Export failed: ${err.message}`;
    statusEl.classList.remove('hidden');
  }
});

document.getElementById('import-backup-btn').addEventListener('click', () => {
  const inp = document.getElementById('import-backup-input');
  inp.value = '';
  inp.click();
});

document.getElementById('import-backup-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const statusEl = document.getElementById('backup-status');
  try {
    const text = await file.text();
    const payload = JSON.parse(text);
    const validation = validateBackupPayload(payload);
    if (!validation.valid) {
      throw new Error(validation.reason);
    }

    const overwriteExisting = document.getElementById('import-overwrite-chk').checked;
    const res = await importBackup(payload, { overwriteExisting, restoreHistory: true });
    statusEl.textContent = `Import complete: ${res.importedCount} imported, ${res.skippedCount} skipped (already present).`;
    statusEl.classList.remove('hidden');
    await refreshAll();
  } catch (err) {
    statusEl.textContent = `Import failed: ${err.message}`;
    statusEl.classList.remove('hidden');
  }
});

document.getElementById('save-settings-btn').addEventListener('click', async () => {
  const counselorName = document.getElementById('setting-counselor-name').value.trim() || 'Anurag';
  const counselorRole =
    document.getElementById('setting-counselor-role').value.trim() || 'Senior Program Consultant';
  const learnerNameMode = document.getElementById('setting-learner-mode').value || 'first';
  const introTemplate = document.getElementById('setting-intro-template').value;
  const stepDelayMs = Number(document.getElementById('setting-delay').value) || 650;
  const confirmTimeoutMs = Number(document.getElementById('setting-timeout').value) || 15000;
  await saveSettings({
    counselorName,
    counselorRole,
    learnerNameMode,
    introTemplate,
    stepDelayMs,
    confirmTimeoutMs,
  });
  const statusEl = document.getElementById('settings-status');
  statusEl.textContent = 'Settings saved.';
  statusEl.classList.remove('hidden');
});

document.getElementById('custom-add-pdf-btn')?.addEventListener('click', () => {
  const sel = document.getElementById('custom-pdf-select');
  if (!sel?.value) return;
  customDraftIds.push(sel.value);
  const slotMap = new Map(currentSnapshot.slots.map((s) => [s.id, s]));
  const unassignedMap = new Map(currentSnapshot.unassigned.map((u) => [u.storageKey, u]));
  renderCustomDraftList(slotMap, unassignedMap);
});

document.getElementById('custom-save-btn')?.addEventListener('click', async () => {
  const nameInput = document.getElementById('custom-pkg-name');
  try {
    await saveCustomPackage({
      name: nameInput.value,
      resourceIds: customDraftIds,
    });
    nameInput.value = '';
    customDraftIds = [];
    await renderPackageManager();
  } catch (err) {
    alert(err.message);
  }
});

refreshAll().catch((err) => {
  console.error('[CN QuickShare] Dashboard error:', err);
});
