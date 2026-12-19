export const GAME_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export type GameMonth = (typeof GAME_MONTHS)[number];

export {
  GAME_VERSIONS,
  DEFAULT_GAME_VERSION,
  LEGACY_GAME_VERSION,
  normalizeGameVersion,
} from '../data/gameVersions';
export type { GameVersion } from '../data/gameVersions';
import { DEFAULT_GAME_VERSION } from '../data/gameVersions';
import type { GameVersion } from '../data/gameVersions';
import { getDifficultyOptionsForVersion } from '../data/versionManifest';

export const DEFAULT_GAME_MONTH: GameMonth = 'January';

export function isGameMonth(value: unknown): value is GameMonth {
  return typeof value === 'string' && (GAME_MONTHS as readonly string[]).includes(value);
}

export type GameDifficulty =
  | 'normal'
  | 'hard'
  | 'impossible'
  | 'impossible2'
  | 'sandbox'
  | 'sandbox_plus';

export function isGameDifficulty(
  value: unknown,
  version: GameVersion = DEFAULT_GAME_VERSION,
): value is GameDifficulty {
  return (
    typeof value === 'string' &&
    getDifficultyOptionsForVersion(version).some((difficulty) => difficulty.value === value)
  );
}

export interface GlobalSettings {
  gameVersion: GameVersion;
  global_pollution: number;
  current_month: GameMonth;
  difficulty: GameDifficulty;
  unlockedResearchIds: string[];
  oreNodesEnabled: boolean;
  showVariantLimited: boolean;
}
