import type { GameDifficulty } from '../types/globalSettings';
import type { GameVersion } from './gameVersions';
import { getVersionManifest } from './versionManifest';

export function getProfitMultiplierForVersion(
  globalPollution: number,
  difficulty: string,
  version: GameVersion,
): number {
  const multiplier = getVersionManifest(version).profitMultipliers[difficulty as GameDifficulty];
  return multiplier ? multiplier(globalPollution) : 0;
}
