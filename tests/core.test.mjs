import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal in-memory IndexedDB + File mock for Node.js testing
const storeMap = new Map();

function createMockRequest(fn) {
  const req = { result: null, error: null, onsuccess: null, onerror: null };
  queueMicrotask(() => {
    try {
      req.result = fn();
      req.onsuccess?.({ target: req });
    } catch (err) {
      req.error = err;
      req.onerror?.({ target: req });
    }
  });
  return req;
}

globalThis.indexedDB = {
  open() {
    const db = {
      objectStoreNames: { contains: () => true },
      createObjectStore: () => ({ createIndex: () => {} }),
      transaction: () => ({
        objectStore: () => ({
          put: (rec) => createMockRequest(() => { storeMap.set(rec.storageKey, rec); return rec.storageKey; }),
          get: (key) => createMockRequest(() => storeMap.get(key) || undefined),
          getAll: () => createMockRequest(() => Array.from(storeMap.values())),
          delete: (key) => createMockRequest(() => { storeMap.delete(key); }),
          clear: () => createMockRequest(() => { storeMap.clear(); }),
        }),
      }),
    };
    const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null };
    queueMicrotask(() => {
      req.result = db;
      req.onsuccess?.({ target: req });
    });
    return req;
  },
};

function makeFakePdfFile(name, content = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF') {
  const buf = new TextEncoder().encode(content).buffer;
  return {
    name,
    size: buf.byteLength,
    async arrayBuffer() {
      return buf;
    },
  };
}

const {
  ALL_RESOURCE_IDS,
  PACKAGE_IDS,
  PACKAGE_MANIFESTS,
  RESOURCE_DEFINITIONS,
  matchFilenameToResource,
} = await import('../core/package-config.js');
const { clearAllPdfs, getAllPdfMetadata, validatePdfBytes } = await import('../core/database.js');
const { getOrderedSequence } = await import('../core/sequence-engine.js');
const { validatePackageForSend } = await import('../core/package-validator.js');
const {
  analyzeBulkUpload,
  deleteCustomPackage,
  exportBackup,
  getCustomPackages,
  getLibrarySnapshot,
  importBackup,
  saveCustomPackage,
  uploadForResourceSlot,
  validateBackupPayload,
} = await import('../core/resource-manager.js');
const {
  ITEM_STATES,
  SESSION_STATES,
  SendingSession,
  isActiveSessionState,
} = await import('../core/sending-session.js');

test('Package manifests have exact counts, unique resources, and separate DA Terms', () => {
  assert.equal(ALL_RESOURCE_IDS.length, 25);
  assert.equal(PACKAGE_MANIFESTS[PACKAGE_IDS.FSD_MERN].resourceIds.length, 8);
  assert.equal(PACKAGE_MANIFESTS[PACKAGE_IDS.FSD_SPRINGBOOT].resourceIds.length, 8);
  assert.equal(PACKAGE_MANIFESTS[PACKAGE_IDS.DATA_ANALYTICS].resourceIds.length, 5);
  assert.equal(PACKAGE_MANIFESTS[PACKAGE_IDS.DATA_SCIENCE].resourceIds.length, 5);
  assert.equal(PACKAGE_MANIFESTS[PACKAGE_IDS.GEN_AI].resourceIds.length, 2);
  assert.equal(PACKAGE_MANIFESTS[PACKAGE_IDS.GENAI_JB].resourceIds.length, 3);

  const mernSeq = getOrderedSequence(PACKAGE_IDS.FSD_MERN).map((x) => x.resourceId);
  assert.deepEqual(mernSeq, [
    'MERN_BROCHURE',
    'MERN_CURRICULUM',
    'SHARED_OS_SD_DBMS_APTI',
    'SHARED_ELECTIVES',
    'SHARED_FSD_TERMS',
    'SHARED_PLACEMENT',
    'SHARED_CAREER_PLAN',
    'SHARED_JBSD_FEES',
  ]);

  const sbSeq = getOrderedSequence(PACKAGE_IDS.FSD_SPRINGBOOT).map((x) => x.resourceId);
  assert.deepEqual(sbSeq, [
    'SB_BROCHURE',
    'SB_CURRICULUM',
    'SHARED_ELECTIVES',
    'SHARED_OS_SD_DBMS_APTI',
    'SHARED_FSD_TERMS',
    'SHARED_PLACEMENT',
    'SHARED_CAREER_PLAN',
    'SHARED_JBSD_FEES',
  ]);

  const daSeq = getOrderedSequence(PACKAGE_IDS.DATA_ANALYTICS).map((x) => x.resourceId);
  assert.deepEqual(daSeq, [
    'DA_BROCHURE',
    'DA_CURRICULUM',
    'DA_TERMS',
    'DA_CAREER_PLAN',
    'DA_JBDA_FEES',
  ]);

  assert.ok(!daSeq.includes('SHARED_FSD_TERMS'));
  assert.ok(daSeq.includes('DA_TERMS'));

  const genAiSeq = getOrderedSequence(PACKAGE_IDS.GEN_AI).map((x) => x.resourceId);
  assert.deepEqual(genAiSeq, ['GENAI_BROCHURE', 'GENAI_FEES']);

  const dscSeq = getOrderedSequence(PACKAGE_IDS.DATA_SCIENCE).map((x) => x.resourceId);
  assert.deepEqual(dscSeq, [
    'DSC_BROCHURE',
    'DSC_CAREER_OUTCOMES',
    'DSC_PLACEMENT',
    'DSC_TERMS',
    'DSC_FEES',
  ]);

  const genAiJbSeq = getOrderedSequence(PACKAGE_IDS.GENAI_JB).map((x) => x.resourceId);
  assert.deepEqual(genAiJbSeq, [
    'GENAI_JB_BROCHURE',
    'GENAI_JB_TERMS',
    'GENAI_JB_FEES',
  ]);
});

test('Filename matching handles case, extra spaces, and distinguishes FSD vs DA Terms', () => {
  assert.deepEqual(matchFilenameToResource('  fsd   mern  BROCHURE.PDF '), {
    status: 'matched',
    resourceIds: ['MERN_BROCHURE'],
  });
  assert.deepEqual(matchFilenameToResource('Terms and Conditions.pdf'), {
    status: 'matched',
    resourceIds: ['SHARED_FSD_TERMS'],
  });
  assert.deepEqual(matchFilenameToResource('DA Terms and Conditions.pdf'), {
    status: 'matched',
    resourceIds: ['DA_TERMS'],
  });
  assert.deepEqual(matchFilenameToResource('Random Document 2026.pdf'), {
    status: 'unrecognized',
    resourceIds: [],
  });
});

test('Upload all 15 PDFs, verify deduplication (15 stored once), and validate all 3 packages', async () => {
  await clearAllPdfs();

  for (const rid of ALL_RESOURCE_IDS) {
    const def = RESOURCE_DEFINITIONS[rid];
    await uploadForResourceSlot(rid, makeFakePdfFile(`${def.label}.pdf`));
  }

  const meta = await getAllPdfMetadata();
  assert.equal(meta.length, 25);

  const snapshot = await getLibrarySnapshot();
  assert.equal(snapshot.filledSlots, 25);
  assert.equal(snapshot.totalSlots, 25);

  const mernVal = await validatePackageForSend(PACKAGE_IDS.FSD_MERN);
  const sbVal = await validatePackageForSend(PACKAGE_IDS.FSD_SPRINGBOOT);
  const daVal = await validatePackageForSend(PACKAGE_IDS.DATA_ANALYTICS);
  const dscVal = await validatePackageForSend(PACKAGE_IDS.DATA_SCIENCE);
  const genAiVal = await validatePackageForSend(PACKAGE_IDS.GEN_AI);
  const genAiJbVal = await validatePackageForSend(PACKAGE_IDS.GENAI_JB);

  assert.equal(mernVal.valid, true);
  assert.equal(mernVal.resolvedItems.length, 8);
  assert.equal(sbVal.valid, true);
  assert.equal(sbVal.resolvedItems.length, 8);
  assert.equal(daVal.valid, true);
  assert.equal(daVal.resolvedItems.length, 5);
  assert.equal(dscVal.valid, true);
  assert.equal(dscVal.resolvedItems.length, 5);
  assert.equal(genAiVal.valid, true);
  assert.equal(genAiVal.resolvedItems.length, 2);
  assert.equal(genAiJbVal.valid, true);
  assert.equal(genAiJbVal.resolvedItems.length, 3);
});

test('Missing file detection stops validation before sending', async () => {
  await clearAllPdfs();
  await uploadForResourceSlot('DA_BROCHURE', makeFakePdfFile('DA Brochure.pdf'));

  const daVal = await validatePackageForSend(PACKAGE_IDS.DATA_ANALYTICS);
  assert.equal(daVal.valid, false);
  assert.equal(daVal.missing.length, 4);
});

test('Invalid / empty PDF is rejected', () => {
  const emptyCheck = validatePdfBytes(new ArrayBuffer(0));
  assert.equal(emptyCheck.valid, false);

  const badHeader = validatePdfBytes(new TextEncoder().encode('Not a PDF').buffer);
  assert.equal(badHeader.valid, false);
});

test('Duplicate filename conflict detection flags multiple matches instead of silent pick', async () => {
  await clearAllPdfs();
  const files = [
    makeFakePdfFile('Terms and Conditions.pdf'),
    makeFakePdfFile('FSD Terms and Conditions.pdf'),
  ];
  const analysis = await analyzeBulkUpload(files);
  assert.equal(analysis.duplicateConflicts.length, 1);
  assert.equal(analysis.duplicateConflicts[0].resourceId, 'SHARED_FSD_TERMS');
  assert.equal(analysis.readyToAssign.length, 0);
});

test('Replacing a PDF preserves exact package sequence', async () => {
  await clearAllPdfs();
  for (const rid of ALL_RESOURCE_IDS) {
    const def = RESOURCE_DEFINITIONS[rid];
    await uploadForResourceSlot(rid, makeFakePdfFile(`${def.label}_v1.pdf`));
  }

  await uploadForResourceSlot('SHARED_ELECTIVES', makeFakePdfFile('FSD_ELECTIVES_UPDATED_v2.pdf'));
  const mernVal = await validatePackageForSend(PACKAGE_IDS.FSD_MERN);
  assert.equal(mernVal.valid, true);
  assert.equal(mernVal.resolvedItems[3].resourceId, 'SHARED_ELECTIVES');
  assert.equal(mernVal.resolvedItems[3].filename, 'FSD_ELECTIVES_UPDATED_v2.pdf');
});

test('Backup export and import preserves PDFs and respects overwrite flag', async () => {
  await clearAllPdfs();
  await uploadForResourceSlot('DA_BROCHURE', makeFakePdfFile('DA Brochure.pdf'));
  const backup = await exportBackup();
  assert.equal(validateBackupPayload(backup).valid, true);
  assert.equal(backup.pdfs.length, 1);

  // Modify slot, then import with overwriteExisting = false -> should skip
  await uploadForResourceSlot('DA_BROCHURE', makeFakePdfFile('DA Brochure NEW.pdf'));
  const skipRes = await importBackup(backup, { overwriteExisting: false });
  assert.equal(skipRes.skippedCount, 1);
  assert.equal(skipRes.importedCount, 0);

  // Import with overwriteExisting = true -> should restore
  const overwriteRes = await importBackup(backup, { overwriteExisting: true });
  assert.equal(overwriteRes.importedCount, 1);
});

test('SendingSession tracks unconfirmed items and active state', () => {
  const session = new SendingSession({
    packageId: PACKAGE_IDS.DATA_ANALYTICS,
    packageName: 'Data Analytics',
    chatKey: 'Learner::123',
    chatTitle: 'Learner',
    items: [
      { resourceId: 'DA_BROCHURE', label: 'DA Brochure', filename: 'DA Brochure.pdf', size: 100 },
      { resourceId: 'DA_CURRICULUM', label: 'DA Curriculum', filename: 'DA Curr.pdf', size: 200 },
    ],
  });

  assert.equal(isActiveSessionState(session.state), true);
  assert.equal(session.getNextUnconfirmedIndex(), 0);
  session.items[0].status = ITEM_STATES.SENT_CONFIRMED;
  assert.equal(session.getNextUnconfirmedIndex(), 1);
  assert.equal(session.getSummary().completed, 1);
  session.state = SESSION_STATES.COMPLETED;
  assert.equal(isActiveSessionState(session.state), false);
});

test('Custom packages preserve user-defined order and validate cleanly', async () => {
  await clearAllPdfs();
  await uploadForResourceSlot('GENAI_FEES', makeFakePdfFile('GenAI Fees.pdf'));
  await uploadForResourceSlot('GENAI_BROCHURE', makeFakePdfFile('Gen AI brochure.pdf'));

  const created = await saveCustomPackage({
    name: 'Fees First Custom',
    resourceIds: ['GENAI_FEES', 'GENAI_BROCHURE'],
  });
  assert.equal((await getCustomPackages()).length, 1);

  const val = await validatePackageForSend(created.id);
  assert.equal(val.valid, true);
  assert.deepEqual(
    val.resolvedItems.map((i) => i.resourceId),
    ['GENAI_FEES', 'GENAI_BROCHURE']
  );

  await deleteCustomPackage(created.id);
  assert.equal((await getCustomPackages()).length, 0);
});
