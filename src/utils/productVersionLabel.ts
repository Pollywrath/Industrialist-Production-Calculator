import { GAME_VERSIONS, LEGACY_GAME_VERSION, type GameVersion } from '../data/gameVersions';

export function addProductVersionLabel(
  productName: string,
  productVersion: GameVersion | undefined,
  currentGameVersion: GameVersion,
) {
  const resolvedVersion = productVersion ?? LEGACY_GAME_VERSION;
  if (resolvedVersion === currentGameVersion) return productName;

  const label = GAME_VERSIONS.find((version) => version.id === resolvedVersion)?.label;
  return label ? `${productName} (${label})` : productName;
}
