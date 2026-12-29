import { MediaAsset } from '../types/editor';

function normalizeFilePath(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/\\/g, '/').trim().toLowerCase();
}

/**
 * Checks whether two media assets are exact duplicates — either by identical normalized disk path
 * or by identical media signature (type + exact byte size + duration + resolution).
 */
export function isSameMediaAsset(a: MediaAsset, b: MediaAsset): boolean {
  if (a.id === b.id) return false;

  const pa = normalizeFilePath(a.filePath);
  const pb = normalizeFilePath(b.filePath);
  if (pa && pb && pa === pb) {
    return true;
  }

  // Fallback content signature for renamed/copied identical files (ignore tiny stub files < 1 KB)
  if (
    a.type === b.type &&
    a.size >= 1024 &&
    a.size === b.size &&
    Math.abs((a.duration || 0) - (b.duration || 0)) < 0.05 &&
    (a.width || 0) === (b.width || 0) &&
    (a.height || 0) === (b.height || 0)
  ) {
    return true;
  }

  return false;
}

/**
 * Returns a map from asset ID to the names of other exact duplicate assets in the media library.
 */
export function findDuplicateMediaMap(assets: MediaAsset[]): Map<string, string[]> {
  const dupMap = new Map<string, string[]>();
  for (let i = 0; i < assets.length; i++) {
    for (let j = i + 1; j < assets.length; j++) {
      const a = assets[i];
      const b = assets[j];
      if (isSameMediaAsset(a, b)) {
        const listA = dupMap.get(a.id) || [];
        listA.push(b.name);
        dupMap.set(a.id, listA);

        const listB = dupMap.get(b.id) || [];
        listB.push(a.name);
        dupMap.set(b.id, listB);
      }
    }
  }
  return dupMap;
}
