import { PACKAGE_MANIFESTS, RESOURCE_DEFINITIONS } from './package-config.js';

/**
 * Deterministic Package Sequence Engine.
 *
 * Rules:
 * - Never uses alphabetical ordering.
 * - Never sorts by upload date or file size.
 * - Never dynamically rearranges package sequences.
 * - Always follows the exact manifest order.
 */
export function getOrderedSequence(packageId) {
  const manifest = PACKAGE_MANIFESTS[packageId];
  if (!manifest) {
    throw new Error(`Unknown package ID: ${packageId}`);
  }

  return manifest.resourceIds.map((resourceId, index) => {
    const def = RESOURCE_DEFINITIONS[resourceId];
    if (!def) {
      throw new Error(`Manifest ${packageId} references unknown resource ${resourceId}`);
    }
    return Object.freeze({
      index,
      order: index + 1,
      resourceId,
      label: def.label,
      category: def.category,
      shared: def.shared,
    });
  });
}

export function getAllPackageSummaries() {
  return Object.values(PACKAGE_MANIFESTS).map((manifest) => ({
    id: manifest.id,
    name: manifest.name,
    buttonLabel: manifest.buttonLabel,
    fullTitle: manifest.fullTitle,
    count: manifest.resourceIds.length,
    sequence: getOrderedSequence(manifest.id),
  }));
}
