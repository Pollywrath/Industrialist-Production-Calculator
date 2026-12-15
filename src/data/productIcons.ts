import { DEFAULT_GAME_VERSION, type GameVersion } from './gameVersions';
import { getProductIconId } from './versionManifest';

export const ASSET_VERSION = import.meta.env.VITE_ICON_VERSION || 'dev';

function withAssetVersion(path: string): string {
  return `${path}?v=${ASSET_VERSION}`;
}

export const INDUS_LOGO_SRC = withAssetVersion('/induslogo.webp');

export function getProductIconPath(
  productId: string,
  version: GameVersion = DEFAULT_GAME_VERSION,
): string | null {
  const effectiveId = getProductIconId(productId, version);
  if (!effectiveId) return null;

  return withAssetVersion(`/icons/${effectiveId}.webp`);
}
