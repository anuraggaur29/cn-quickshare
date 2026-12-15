import { PACKAGE_MANIFESTS, RESOURCE_DEFINITIONS } from './package-config.js';
import { getPdfRecord, validatePdfBytes } from './database.js';

/**
 * Validate a package before sending begins.
 * Stops before sending the first PDF if any resource is missing, empty, or invalid.
 */
export async function validatePackageForSend(packageId) {
  const manifest = PACKAGE_MANIFESTS[packageId];
  if (!manifest) {
    return {
      valid: false,
      error: `Unknown package ID: ${packageId}`,
      missing: [],
      invalid: [],
      resolvedItems: [],
    };
  }

  const missing = [];
  const invalid = [];
  const resolvedItems = [];

  for (let i = 0; i < manifest.resourceIds.length; i++) {
    const resourceId = manifest.resourceIds[i];
    const def = RESOURCE_DEFINITIONS[resourceId];
    if (!def) {
      missing.push({ resourceId, label: resourceId, index: i });
      continue;
    }

    let record;
    try {
      record = await getPdfRecord(resourceId);
    } catch (err) {
      invalid.push({
        resourceId,
        label: def.label,
        index: i,
        reason: err.message || 'IndexedDB read failure',
      });
      continue;
    }

    if (!record) {
      missing.push({ resourceId, label: def.label, index: i });
      continue;
    }

    const pdfCheck = validatePdfBytes(record.data);
    if (!pdfCheck.valid) {
      invalid.push({
        resourceId,
        label: def.label,
        filename: record.filename,
        index: i,
        reason: pdfCheck.reason,
      });
      continue;
    }

    resolvedItems.push({
      index: i,
      order: i + 1,
      resourceId,
      label: def.label,
      filename: record.filename,
      size: record.size,
      shared: def.shared,
    });
  }

  const valid = missing.length === 0 && invalid.length === 0 && resolvedItems.length === manifest.resourceIds.length;

  let error = null;
  if (!valid) {
    const parts = [];
    if (missing.length > 0) {
      parts.push(`Missing (${missing.length}): ${missing.map((m) => m.label).join(', ')}`);
    }
    if (invalid.length > 0) {
      parts.push(`Invalid (${invalid.length}): ${invalid.map((inv) => `${inv.label} (${inv.reason})`).join(', ')}`);
    }
    error = parts.join(' | ');
  }

  return {
    valid,
    packageId: manifest.id,
    packageName: manifest.name,
    totalRequired: manifest.resourceIds.length,
    resolvedItems,
    missing,
    invalid,
    error,
  };
}
