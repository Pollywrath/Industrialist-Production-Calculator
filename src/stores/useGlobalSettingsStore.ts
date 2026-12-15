import { create } from 'zustand';
import { getAllResearches } from '../data/lookup';
import {
  getBlockedResearchIdsForResearches,
  getInitialUnlockedResearchIds,
} from '../data/researchRules';
import {
  DEFAULT_GAME_VERSION,
  GAME_VERSIONS,
  DEFAULT_GAME_MONTH,
  isGameDifficulty,
  normalizeGameVersion,
  type GameVersion,
  type GameDifficulty,
  type GameMonth,
} from '../types/globalSettings';
import {
  getDifficultyOptionsForVersion,
  getDifficultyRulesForVersion,
} from '../data/versionManifest';

export interface GlobalSettings {
  gameVersion: GameVersion;
  global_pollution: number;
  current_month: GameMonth;
  difficulty: GameDifficulty;
  unlockedResearchIds: string[];
  oreNodesEnabled: boolean;
  showVariantLimited: boolean;
}

interface GlobalSettingsState {
  settings: GlobalSettings;
  setGameVersion: (value: GameVersion) => void;
  setGlobalPollution: (value: number) => void;
  setCurrentMonth: (month: GameMonth) => void;
  setDifficulty: (value: GameDifficulty) => void;
  setUnlockedResearchIds: (value: string[] | ((prev: string[]) => string[])) => void;
  setOreNodesEnabled: (value: boolean) => void;
  setShowVariantLimited: (value: boolean) => void;
  importSettings: (settings: Partial<GlobalSettings>) => void;
}

export const useGlobalSettingsStore = create<GlobalSettingsState>((set) => {
  return {
    settings: {
      gameVersion: DEFAULT_GAME_VERSION,
      global_pollution: 10,
      current_month: DEFAULT_GAME_MONTH,
      difficulty: 'sandbox',
      unlockedResearchIds: [],
      oreNodesEnabled: false,
      showVariantLimited: false,
    },
    setGameVersion: (gameVersion: GameVersion) =>
      set((state) => {
        if (!GAME_VERSIONS.some((version) => version.id === gameVersion)) return state;
        if (state.settings.gameVersion === gameVersion) return state;
        const availableDifficulties = getDifficultyOptionsForVersion(gameVersion);
        const currentDifficultyIsAvailable = availableDifficulties.some(
          ({ value }) => value === state.settings.difficulty,
        );
        const difficulty = currentDifficultyIsAvailable
          ? state.settings.difficulty
          : (availableDifficulties[0]?.value ?? state.settings.difficulty);
        const researches = getAllResearches(gameVersion);
        const rules = getDifficultyRulesForVersion(gameVersion, difficulty);
        const validResearchIds = new Set(researches.map((research) => research.id));
        const blockedResearchIds = getBlockedResearchIdsForResearches(
          gameVersion,
          difficulty,
          researches,
        );
        const defaultUnlockedResearchIds = getInitialUnlockedResearchIds(
          gameVersion,
          difficulty,
          researches,
        );
        const unlockedResearchIds = rules.research.unlockAllResearch
          ? defaultUnlockedResearchIds
          : Array.from(
              new Set([
                ...state.settings.unlockedResearchIds.filter(
                  (researchId) =>
                    validResearchIds.has(researchId) && !blockedResearchIds.has(researchId),
                ),
                ...defaultUnlockedResearchIds,
              ]),
            );
        const difficultyChanged = difficulty !== state.settings.difficulty;
        let oreNodesEnabled = state.settings.oreNodesEnabled;
        if (difficultyChanged) {
          oreNodesEnabled = rules.worldSettings.defaultsOnSelect.oreNodesEnabled ?? false;
        }
        oreNodesEnabled = rules.worldSettings.forced.oreNodesEnabled ?? oreNodesEnabled;
        const minimumPollution = rules.worldSettings.minimumGlobalPollution;
        return {
          settings: {
            ...state.settings,
            gameVersion,
            difficulty,
            oreNodesEnabled,
            global_pollution:
              minimumPollution === null
                ? state.settings.global_pollution
                : Math.max(state.settings.global_pollution, minimumPollution),
            unlockedResearchIds: [...unlockedResearchIds],
          },
        };
      }),
    setGlobalPollution: (value: number) =>
      set((state) => {
        const minimumPollution = getDifficultyRulesForVersion(
          state.settings.gameVersion,
          state.settings.difficulty,
        ).worldSettings.minimumGlobalPollution;
        const finalValue = minimumPollution === null ? value : Math.max(value, minimumPollution);
        if (state.settings.global_pollution === finalValue) return state;

        const nextSettings = { ...state.settings, global_pollution: finalValue };
        return { settings: nextSettings };
      }),
    setCurrentMonth: (current_month: GameMonth) =>
      set((state) => {
        if (state.settings.current_month === current_month) return state;
        return { settings: { ...state.settings, current_month } };
      }),
    setDifficulty: (difficulty: GameDifficulty) =>
      set((state) => {
        if (!isGameDifficulty(difficulty, state.settings.gameVersion)) return state;
        if (state.settings.difficulty === difficulty) return state;

        const version = state.settings.gameVersion;
        const rules = getDifficultyRulesForVersion(version, difficulty);
        const researches = getAllResearches(version);
        const unlockedResearchIds = getInitialUnlockedResearchIds(version, difficulty, researches);
        const minimumPollution = rules.worldSettings.minimumGlobalPollution;
        const global_pollution =
          minimumPollution === null
            ? state.settings.global_pollution
            : Math.max(state.settings.global_pollution, minimumPollution);
        let oreNodesEnabled =
          rules.worldSettings.defaultsOnSelect.oreNodesEnabled ?? state.settings.oreNodesEnabled;
        oreNodesEnabled = rules.worldSettings.forced.oreNodesEnabled ?? oreNodesEnabled;

        const nextSettings = {
          ...state.settings,
          difficulty,
          unlockedResearchIds,
          global_pollution,
          oreNodesEnabled,
        };
        return { settings: nextSettings };
      }),
    setUnlockedResearchIds: (value) =>
      set((state) => {
        const nextIds =
          typeof value === 'function' ? value(state.settings.unlockedResearchIds) : value;
        const nextSettings = { ...state.settings, unlockedResearchIds: nextIds };
        return { settings: nextSettings };
      }),
    setOreNodesEnabled: (oreNodesEnabled: boolean) =>
      set((state) => {
        const forcedValue = getDifficultyRulesForVersion(
          state.settings.gameVersion,
          state.settings.difficulty,
        ).worldSettings.forced.oreNodesEnabled;
        if (forcedValue !== undefined && oreNodesEnabled !== forcedValue) return state;
        if (state.settings.oreNodesEnabled === oreNodesEnabled) return state;
        const nextSettings = { ...state.settings, oreNodesEnabled };
        return { settings: nextSettings };
      }),
    setShowVariantLimited: (showVariantLimited: boolean) =>
      set((state) => {
        if (state.settings.showVariantLimited === showVariantLimited) return state;
        const nextSettings = { ...state.settings, showVariantLimited };
        return { settings: nextSettings };
      }),
    importSettings: (settings) =>
      set((state) => {
        const gameVersion = normalizeGameVersion(
          settings.gameVersion ?? state.settings.gameVersion,
        );
        const requestedDifficulty = settings.difficulty ?? state.settings.difficulty;
        const availableDifficulties = getDifficultyOptionsForVersion(gameVersion);
        const difficulty = availableDifficulties.some(({ value }) => value === requestedDifficulty)
          ? requestedDifficulty
          : (availableDifficulties[0]?.value ?? state.settings.difficulty);
        const rules = getDifficultyRulesForVersion(gameVersion, difficulty);
        const minimumPollution = rules.worldSettings.minimumGlobalPollution;
        let global_pollution = settings.global_pollution ?? state.settings.global_pollution;
        if (minimumPollution !== null) {
          global_pollution = Math.max(global_pollution, minimumPollution);
        }
        const oreNodesEnabled =
          rules.worldSettings.forced.oreNodesEnabled ??
          settings.oreNodesEnabled ??
          state.settings.oreNodesEnabled;
        const nextSettings = {
          gameVersion,
          global_pollution: settings.global_pollution ?? state.settings.global_pollution,
          current_month: settings.current_month ?? state.settings.current_month,
          difficulty,
          unlockedResearchIds: settings.unlockedResearchIds ?? state.settings.unlockedResearchIds,
          oreNodesEnabled,
          showVariantLimited: settings.showVariantLimited ?? state.settings.showVariantLimited,
        };
        nextSettings.global_pollution = global_pollution;
        return { settings: nextSettings };
      }),
  };
});
