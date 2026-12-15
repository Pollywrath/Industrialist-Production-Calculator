import { create } from 'zustand';
import type { Product, Machine, Recipe, Research } from '../types/data';
import {
  getAllProducts,
  getProduct,
  getAllMachines,
  getMachine,
  getAllResearches,
  getResearch,
  getRecipe,
  getAllRecipes,
  getDeletedProduct,
  getDeletedMachine,
  getDeletedResearch,
  getDeletedRecipe,
  isBaselineProduct,
  isBaselineMachine,
  isBaselineResearch,
  isBaselineRecipe,
  reloadDatabase,
} from '../data/lookup';
import { getSpecialRecipe, isSpecialRecipeDeleted } from '../data/registry';
import {
  batchSaveDataOverrides,
  clearDataOverrides,
  deleteDataOverride,
  clearCategoryDataOverrides,
} from '../persistence/idb';
import { useUIStore } from './useUIStore';
import {
  validateProduct,
  validateMachine,
  validateResearch,
  validateRecipe,
} from '../utils/dataValidation';
import {
  DEFAULT_GAME_VERSION,
  GAME_VERSIONS,
  makeDataOverrideId,
  type GameVersion,
} from '../data/gameVersions';

export interface PendingEdits {
  products: Record<string, Partial<Product> & { _tombstone?: boolean; _isNew?: boolean }>;
  machines: Record<string, Partial<Machine> & { _tombstone?: boolean; _isNew?: boolean }>;
  recipes: Record<string, Partial<Recipe> & { _tombstone?: boolean; _isNew?: boolean }>;
  researches: Record<string, Partial<Research> & { _tombstone?: boolean; _isNew?: boolean }>;
}

export interface DataOverlayViewState {
  mainTab: 'editing' | 'comparing';
  editTab: 'products' | 'machines' | 'recipes' | 'researches';
  selectedProductId: string | null;
  selectedMachineId: string | null;
  selectedRecipeId: string | null;
  selectedResearchId: string | null;
  searchQuery: string;
  customOnly: boolean;
  gameVersion: GameVersion;
}

export function overlayPendingEdit<T extends { id: string }>(
  baseline: T | undefined,
  pending: (Partial<T> & { _tombstone?: boolean; _isNew?: boolean }) | undefined,
): T | null {
  if (pending?._tombstone) return null;
  if (!baseline) {
    if (pending?._isNew) {
      return pending as unknown as T;
    }
    return null;
  }
  return pending ? ({ ...baseline, ...pending } as T) : baseline;
}
interface DataState {
  pendingEdits: PendingEdits;
  dataOverlayVersion: GameVersion;
  searchQuery: string;
  customOnly: boolean;
  dataOverlayMainTab: DataOverlayViewState['mainTab'];
  dataOverlayEditTab: DataOverlayViewState['editTab'];
  selectedProductId: string | null;
  selectedMachineId: string | null;
  selectedRecipeId: string | null;
  selectedResearchId: string | null;
  dbVersion: number;

  setSearchQuery: (query: string) => void;
  setCustomOnly: (customOnly: boolean) => void;
  setDataOverlayVersion: (version: GameVersion) => boolean;
  setDataOverlayMainTab: (tab: DataOverlayViewState['mainTab']) => void;
  setDataOverlayEditTab: (tab: DataOverlayViewState['editTab']) => void;
  setSelectedProductId: (id: string | null) => void;
  setSelectedMachineId: (id: string | null) => void;
  setSelectedRecipeId: (id: string | null) => void;
  setSelectedResearchId: (id: string | null) => void;
  captureDataOverlayView: () => DataOverlayViewState;
  restoreDataOverlayView: (snapshot: DataOverlayViewState) => void;
  updateProductPendingEdit: (id: string, updates: Partial<Product>) => string;
  addProduct: (name?: string) => string;
  deleteProduct: (id: string) => void;
  updateMachinePendingEdit: (id: string, updates: Partial<Machine>) => string;
  addMachine: (name?: string) => string;
  deleteMachine: (id: string) => void;
  updateRecipePendingEdit: (id: string, updates: Partial<Recipe>) => string;
  addRecipe: (name?: string, machineId?: string) => string;
  deleteRecipe: (id: string) => void;
  updateResearchPendingEdit: (id: string, updates: Partial<Research>) => string;
  addResearch: (name?: string) => string;
  deleteResearch: (id: string) => void;
  restoreProductDefault: (id: string) => Promise<void>;
  restoreMachineDefault: (id: string) => Promise<void>;
  restoreRecipeDefault: (id: string) => Promise<void>;
  restoreResearchDefault: (id: string) => Promise<void>;
  discardEdits: () => void;
  saveEdits: () => Promise<void>;
  restoreDefaults: (category?: 'products' | 'machines' | 'recipes' | 'researches') => Promise<void>;
}

function slugifyIdPart(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function findUniqueId<T extends { id: string }>(
  firstCandidate: string,
  existing: readonly T[],
  pending: Record<string, unknown>,
  nextCandidate: (attempt: number) => string,
): string {
  let candidate = firstCandidate;
  let attempt = 1;

  while (existing.some((item) => item.id === candidate) || candidate in pending) {
    candidate = nextCandidate(attempt);
    attempt++;
  }

  return candidate;
}

function getAllEntriesAcrossVersions<T>(getEntries: (version: GameVersion) => T[]): T[] {
  return GAME_VERSIONS.flatMap(({ id }) => getEntries(id));
}

async function restoreVersionedEntry(
  category: string,
  id: string,
  version: GameVersion,
  existsInStaticData: boolean,
  deletedRecord: Record<string, unknown> | undefined,
): Promise<boolean> {
  const dbKey = makeDataOverrideId(category, id, version);
  if (existsInStaticData || !deletedRecord) {
    await deleteDataOverride(dbKey);
  } else {
    const data =
      category === 'special_recipe'
        ? { _restoreStatic: true, version }
        : (() => {
            const restoredRecord = { ...deletedRecord };
            delete restoredRecord._tombstone;
            delete restoredRecord._isNew;
            return { ...restoredRecord, id, version };
          })();
    const success = await batchSaveDataOverrides([
      {
        id: dbKey,
        data,
      },
    ]);
    if (!success) {
      await useUIStore.getState().confirm({
        title: 'Restore Failed',
        message:
          'This entry could not be returned to the selected version. Your data was preserved.',
        confirmLabel: 'Dismiss',
        intent: 'error',
      });
      return false;
    }
  }
  await reloadDatabase();
  return true;
}

export function generateUniqueProductId(
  name: string,
  existingProducts: Product[],
  pendingProducts: Record<string, Partial<Product> & { _tombstone?: boolean; _isNew?: boolean }>,
): string {
  const baseSlug = slugifyIdPart(name) || 'product';
  const baseId = baseSlug.startsWith('p_') ? baseSlug : `p_${baseSlug}`;
  return findUniqueId(
    baseId,
    existingProducts,
    pendingProducts,
    (attempt) => `${baseId}_${attempt}`,
  );
}

export function generateUniqueMachineId(
  name: string,
  existingMachines: Machine[],
  pendingMachines: Record<string, Partial<Machine> & { _tombstone?: boolean; _isNew?: boolean }>,
): string {
  const baseSlug = slugifyIdPart(name) || 'machine';
  const baseId = baseSlug.startsWith('m_') ? baseSlug : `m_${baseSlug}`;
  return findUniqueId(
    baseId,
    existingMachines,
    pendingMachines,
    (attempt) => `${baseId}_${attempt}`,
  );
}

export function generateUniqueResearchId(
  name: string,
  category: string,
  existingResearches: Research[],
  pendingResearches: Record<string, Partial<Research> & { _tombstone?: boolean; _isNew?: boolean }>,
): string {
  const catSlug = slugifyIdPart(category || '');
  const nameSlug = slugifyIdPart(name);
  const combined = catSlug ? `${catSlug}_${nameSlug}` : nameSlug;
  const baseSlug = combined || 'research';
  const baseId = baseSlug.startsWith('s_') ? baseSlug : `s_${baseSlug}`;
  return findUniqueId(
    baseId,
    existingResearches,
    pendingResearches,
    (attempt) => `${baseId}_${attempt}`,
  );
}

export function generateUniqueRecipeId(
  machineId: string,
  existingRecipes: Recipe[],
  pendingRecipes: Record<string, Partial<Recipe> & { _tombstone?: boolean; _isNew?: boolean }>,
): string {
  let baseId = machineId || 'unassigned';
  if (baseId.startsWith('m_')) {
    baseId = 'r_' + baseId.substring(2);
  } else if (!baseId.startsWith('r_')) {
    baseId = 'r_' + baseId;
  }

  return findUniqueId(`${baseId}_01`, existingRecipes, pendingRecipes, (attempt) => {
    const recipeNumber = attempt + 1;
    const suffix = recipeNumber < 10 ? `0${recipeNumber}` : `${recipeNumber}`;
    return `${baseId}_${suffix}`;
  });
}

export const useDataStore = create<DataState>((set, get) => ({
  pendingEdits: {
    products: {},
    machines: {},
    recipes: {},
    researches: {},
  },
  dataOverlayVersion: DEFAULT_GAME_VERSION,
  searchQuery: '',
  customOnly: false,
  dataOverlayMainTab: 'editing',
  dataOverlayEditTab: 'products',
  selectedProductId: null,
  selectedMachineId: null,
  selectedRecipeId: null,
  selectedResearchId: null,
  dbVersion: 0,

  setSearchQuery: (query) => set({ searchQuery: query }),
  setCustomOnly: (customOnly) => set({ customOnly }),
  setDataOverlayVersion: (version) => {
    const state = get();
    if (state.dataOverlayVersion === version) return true;
    const hasExistingEdits = [
      ...Object.values(state.pendingEdits.products),
      ...Object.values(state.pendingEdits.machines),
      ...Object.values(state.pendingEdits.recipes),
      ...Object.values(state.pendingEdits.researches),
    ].some((entry) => !entry._isNew);
    if (hasExistingEdits) return false;
    set({ dataOverlayVersion: version });
    return true;
  },
  setDataOverlayMainTab: (tab) => set({ dataOverlayMainTab: tab }),
  setDataOverlayEditTab: (tab) => set({ dataOverlayEditTab: tab }),
  setSelectedProductId: (id) => set({ selectedProductId: id }),
  setSelectedMachineId: (id) => set({ selectedMachineId: id }),
  setSelectedRecipeId: (id) => set({ selectedRecipeId: id }),
  setSelectedResearchId: (id) => set({ selectedResearchId: id }),
  captureDataOverlayView: () => {
    const state = get();
    return {
      mainTab: state.dataOverlayMainTab,
      editTab: state.dataOverlayEditTab,
      selectedProductId: state.selectedProductId,
      selectedMachineId: state.selectedMachineId,
      selectedRecipeId: state.selectedRecipeId,
      selectedResearchId: state.selectedResearchId,
      searchQuery: state.searchQuery,
      customOnly: state.customOnly,
      gameVersion: state.dataOverlayVersion,
    };
  },
  restoreDataOverlayView: (snapshot) =>
    set({
      dataOverlayMainTab: snapshot.mainTab,
      dataOverlayEditTab: snapshot.editTab,
      selectedProductId: snapshot.selectedProductId,
      selectedMachineId: snapshot.selectedMachineId,
      selectedRecipeId: snapshot.selectedRecipeId,
      selectedResearchId: snapshot.selectedResearchId,
      searchQuery: snapshot.searchQuery,
      customOnly: snapshot.customOnly,
      dataOverlayVersion: snapshot.gameVersion,
    }),

  updateProductPendingEdit: (id, updates) => {
    let targetId = id;
    set((state) => {
      const prevEdit = state.pendingEdits.products[id] || {};
      const nextProducts = { ...state.pendingEdits.products };

      if (prevEdit._isNew && updates.name !== undefined && updates.name !== prevEdit.name) {
        const otherPending = { ...state.pendingEdits.products };
        delete otherPending[id];
        targetId = generateUniqueProductId(
          updates.name,
          getAllEntriesAcrossVersions(getAllProducts),
          otherPending,
        );

        delete nextProducts[id];
        nextProducts[targetId] = {
          ...prevEdit,
          ...updates,
          id: targetId,
        };
      } else {
        nextProducts[id] = {
          ...prevEdit,
          ...updates,
        };
      }

      return {
        pendingEdits: {
          ...state.pendingEdits,
          products: nextProducts,
        },
      };
    });
    return targetId;
  },

  updateResearchPendingEdit: (id, updates) => {
    let targetId = id;
    set((state) => {
      const prevEdit = state.pendingEdits.researches[id] || {};
      const nextResearches = { ...state.pendingEdits.researches };

      const activeCategory =
        updates.category !== undefined ? updates.category : prevEdit.category || 'Production';
      const activeName = updates.name !== undefined ? updates.name : prevEdit.name || '';

      const nameChanged = updates.name !== undefined && updates.name !== prevEdit.name;
      const catChanged = updates.category !== undefined && updates.category !== prevEdit.category;

      if (prevEdit._isNew && (nameChanged || catChanged)) {
        const otherPending = { ...state.pendingEdits.researches };
        delete otherPending[id];
        targetId = generateUniqueResearchId(
          activeName,
          activeCategory,
          getAllEntriesAcrossVersions(getAllResearches),
          otherPending,
        );

        delete nextResearches[id];
        nextResearches[targetId] = {
          ...prevEdit,
          ...updates,
          id: targetId,
        };
      } else {
        nextResearches[id] = {
          ...prevEdit,
          ...updates,
        };
      }

      return {
        pendingEdits: {
          ...state.pendingEdits,
          researches: nextResearches,
        },
      };
    });
    return targetId;
  },

  addProduct: (name = 'New Product') => {
    let generatedId = '';
    set((state) => {
      const activeProducts = getAllEntriesAcrossVersions(getAllProducts);
      generatedId = generateUniqueProductId(name, activeProducts, state.pendingEdits.products);

      const newProduct: Product = {
        id: generatedId,
        name,
        sell_price: 0,
        rp_multiplier: 1,
        type: 'Item',
      };

      return {
        pendingEdits: {
          ...state.pendingEdits,
          products: {
            ...state.pendingEdits.products,
            [generatedId]: {
              ...newProduct,
              _isNew: true,
            },
          },
        },
      };
    });
    return generatedId;
  },

  deleteProduct: (id: string) =>
    set((state) => {
      const pending = state.pendingEdits.products[id];
      const nextProducts = { ...state.pendingEdits.products };

      if (pending?._isNew) {
        delete nextProducts[id];
      } else {
        nextProducts[id] = {
          ...nextProducts[id],
          _tombstone: true,
        };
      }

      return {
        pendingEdits: {
          ...state.pendingEdits,
          products: nextProducts,
        },
      };
    }),

  updateMachinePendingEdit: (id, updates) => {
    let targetId = id;
    set((state) => {
      const prevEdit = state.pendingEdits.machines[id] || {};
      const nextMachines = { ...state.pendingEdits.machines };

      if (prevEdit._isNew && updates.name !== undefined && updates.name !== prevEdit.name) {
        const otherPending = { ...state.pendingEdits.machines };
        delete otherPending[id];
        targetId = generateUniqueMachineId(
          updates.name,
          getAllEntriesAcrossVersions(getAllMachines),
          otherPending,
        );

        delete nextMachines[id];
        nextMachines[targetId] = {
          ...prevEdit,
          ...updates,
          id: targetId,
        };
      } else {
        nextMachines[id] = {
          ...prevEdit,
          ...updates,
        };
      }

      return {
        pendingEdits: {
          ...state.pendingEdits,
          machines: nextMachines,
        },
      };
    });
    return targetId;
  },

  addMachine: (name = 'New Machine') => {
    let generatedId = '';
    set((state) => {
      const activeMachines = getAllEntriesAcrossVersions(getAllMachines);
      generatedId = generateUniqueMachineId(name, activeMachines, state.pendingEdits.machines);

      const newMachine: Machine = {
        id: generatedId,
        name,
        cost: 100,
        tier: 1,
        size: { x: 1, y: 1 },
        variant: '',
        limited: false,
        research: '',
        category: 'Factory',
        subcategory: 'Assembler',
      };

      return {
        pendingEdits: {
          ...state.pendingEdits,
          machines: {
            ...state.pendingEdits.machines,
            [generatedId]: {
              ...newMachine,
              _isNew: true,
            },
          },
        },
      };
    });
    return generatedId;
  },

  deleteMachine: (id: string) =>
    set((state) => {
      const pending = state.pendingEdits.machines[id];
      const nextMachines = { ...state.pendingEdits.machines };

      if (pending?._isNew) {
        delete nextMachines[id];
      } else {
        nextMachines[id] = {
          ...nextMachines[id],
          _tombstone: true,
        };
      }

      return {
        pendingEdits: {
          ...state.pendingEdits,
          machines: nextMachines,
        },
      };
    }),

  updateRecipePendingEdit: (id, updates) => {
    if (getSpecialRecipe(id, get().dataOverlayVersion)) return id;

    let targetId = id;
    set((state) => {
      const prevEdit = state.pendingEdits.recipes[id] || {};
      const nextRecipes = { ...state.pendingEdits.recipes };

      const activeMachine =
        updates.machine_id !== undefined
          ? updates.machine_id
          : prevEdit.machine_id || 'm_assembler';

      const machChanged =
        updates.machine_id !== undefined && updates.machine_id !== prevEdit.machine_id;

      if (prevEdit._isNew && machChanged) {
        const otherPending = { ...state.pendingEdits.recipes };
        delete otherPending[id];
        targetId = generateUniqueRecipeId(
          activeMachine,
          getAllEntriesAcrossVersions(getAllRecipes),
          otherPending,
        );

        delete nextRecipes[id];
        nextRecipes[targetId] = {
          ...prevEdit,
          ...updates,
          id: targetId,
        };
      } else {
        nextRecipes[id] = {
          ...prevEdit,
          ...updates,
        };
      }

      return {
        pendingEdits: {
          ...state.pendingEdits,
          recipes: nextRecipes,
        },
      };
    });
    return targetId;
  },

  addRecipe: (name = 'New Recipe', machineId = 'm_assembler') => {
    let generatedId = '';
    set((state) => {
      const activeRecipes = getAllEntriesAcrossVersions(getAllRecipes);
      generatedId = generateUniqueRecipeId(machineId, activeRecipes, state.pendingEdits.recipes);

      const newRecipe: Recipe = {
        id: generatedId,
        name,
        machine_id: machineId,
        cycle_time: 1,
        power_use: 100,
        power_type: 'MV',
        pollution: 0,
        inputs: [],
        outputs: [],
      };

      return {
        pendingEdits: {
          ...state.pendingEdits,
          recipes: {
            ...state.pendingEdits.recipes,
            [generatedId]: {
              ...newRecipe,
              _isNew: true,
            },
          },
        },
      };
    });
    return generatedId;
  },

  deleteRecipe: (id: string) =>
    set((state) => {
      const pending = state.pendingEdits.recipes[id];
      const nextRecipes = { ...state.pendingEdits.recipes };

      if (pending?._isNew) {
        delete nextRecipes[id];
      } else {
        nextRecipes[id] = {
          ...nextRecipes[id],
          _tombstone: true,
        };
      }

      return {
        pendingEdits: {
          ...state.pendingEdits,
          recipes: nextRecipes,
        },
      };
    }),

  addResearch: (name = 'New Research') => {
    let generatedId = '';
    set((state) => {
      const activeResearches = getAllEntriesAcrossVersions(getAllResearches);
      generatedId = generateUniqueResearchId(
        name,
        'Production',
        activeResearches,
        state.pendingEdits.researches,
      );

      const newResearch: Research = {
        id: generatedId,
        name,
        rp_cost: 100,
        category: 'Production',
        prerequisites: [],
      };

      return {
        pendingEdits: {
          ...state.pendingEdits,
          researches: {
            ...state.pendingEdits.researches,
            [generatedId]: {
              ...newResearch,
              _isNew: true,
            },
          },
        },
      };
    });
    return generatedId;
  },

  deleteResearch: (id: string) =>
    set((state) => {
      const pending = state.pendingEdits.researches[id];
      const nextResearches = { ...state.pendingEdits.researches };

      if (pending?._isNew) {
        delete nextResearches[id];
      } else {
        nextResearches[id] = {
          ...nextResearches[id],
          _tombstone: true,
        };
      }

      return {
        pendingEdits: {
          ...state.pendingEdits,
          researches: nextResearches,
        },
      };
    }),

  restoreProductDefault: async (id: string) => {
    const version = get().dataOverlayVersion;
    const restored = await restoreVersionedEntry(
      'product',
      id,
      version,
      isBaselineProduct(id, version),
      getDeletedProduct(id, version) as unknown as Record<string, unknown> | undefined,
    );
    if (!restored) return;
    set((state) => {
      const nextProducts = { ...state.pendingEdits.products };
      delete nextProducts[id];
      return {
        pendingEdits: {
          ...state.pendingEdits,
          products: nextProducts,
        },
        dbVersion: state.dbVersion + 1,
      };
    });
  },

  restoreMachineDefault: async (id: string) => {
    const version = get().dataOverlayVersion;
    const restored = await restoreVersionedEntry(
      'machine',
      id,
      version,
      isBaselineMachine(id, version),
      getDeletedMachine(id, version) as unknown as Record<string, unknown> | undefined,
    );
    if (!restored) return;
    set((state) => {
      const nextMachines = { ...state.pendingEdits.machines };
      delete nextMachines[id];
      return {
        pendingEdits: {
          ...state.pendingEdits,
          machines: nextMachines,
        },
        dbVersion: state.dbVersion + 1,
      };
    });
  },

  restoreRecipeDefault: async (id: string) => {
    const version = get().dataOverlayVersion;
    const isSpecial = !!getSpecialRecipe(id, version) || isSpecialRecipeDeleted(id, version);
    const restored = await restoreVersionedEntry(
      isSpecial ? 'special_recipe' : 'recipe',
      id,
      version,
      isBaselineRecipe(id, version),
      getDeletedRecipe(id, version) as unknown as Record<string, unknown> | undefined,
    );
    if (!restored) return;
    set((state) => {
      const nextRecipes = { ...state.pendingEdits.recipes };
      delete nextRecipes[id];
      return {
        pendingEdits: {
          ...state.pendingEdits,
          recipes: nextRecipes,
        },
        dbVersion: state.dbVersion + 1,
      };
    });
  },

  restoreResearchDefault: async (id: string) => {
    const version = get().dataOverlayVersion;
    const restored = await restoreVersionedEntry(
      'research',
      id,
      version,
      isBaselineResearch(id, version),
      getDeletedResearch(id, version) as unknown as Record<string, unknown> | undefined,
    );
    if (!restored) return;
    set((state) => {
      const nextResearches = { ...state.pendingEdits.researches };
      delete nextResearches[id];
      return {
        pendingEdits: {
          ...state.pendingEdits,
          researches: nextResearches,
        },
        dbVersion: state.dbVersion + 1,
      };
    });
  },

  discardEdits: () =>
    set({
      pendingEdits: {
        products: {},
        machines: {},
        recipes: {},
        researches: {},
      },
    }),

  saveEdits: async () => {
    const { pendingEdits, dataOverlayVersion } = get();

    for (const [id, editData] of Object.entries(pendingEdits.products)) {
      if (editData._tombstone) continue;
      const existing = getProduct(id, dataOverlayVersion);
      const compiled = existing ? { ...existing, ...editData } : editData;
      const validation = validateProduct(compiled);
      if (!validation.valid) {
        const errorMsg = validation.errors
          .map((err) => `- ${err.field}: ${err.message}`)
          .join('\n');
        await useUIStore.getState().confirm({
          title: 'Product Validation Failed',
          message: `The product "${compiled.name || id}" has invalid properties:\n${errorMsg}`,
          confirmLabel: 'Dismiss',
          intent: 'error',
        });
        return;
      }
    }

    const validResearches = new Set(getAllResearches(dataOverlayVersion).map((r) => r.id));
    for (const [id, editData] of Object.entries(pendingEdits.researches)) {
      if (editData._tombstone) {
        validResearches.delete(id);
      } else if (editData._isNew) {
        validResearches.add(id);
      }
    }
    const validMachineIds = new Set(getAllMachines(dataOverlayVersion).map((m) => m.id));
    for (const [id, editData] of Object.entries(pendingEdits.machines)) {
      if (editData._tombstone) {
        validMachineIds.delete(id);
      } else if (editData._isNew) {
        validMachineIds.add(id);
      }
    }

    for (const [id, editData] of Object.entries(pendingEdits.machines)) {
      if (editData._tombstone) continue;
      const existing = getMachine(id, dataOverlayVersion);
      const compiled = existing ? { ...existing, ...editData } : editData;
      const validation = validateMachine(
        compiled,
        validResearches,
        validMachineIds,
        false,
        dataOverlayVersion,
      );
      if (!validation.valid) {
        const errorMsg = validation.errors
          .map((err) => `- ${err.field}: ${err.message}`)
          .join('\n');
        await useUIStore.getState().confirm({
          title: 'Machine Validation Failed',
          message: `The machine "${compiled.name || id}" has invalid properties:\n${errorMsg}`,
          confirmLabel: 'Dismiss',
          intent: 'error',
        });
        return;
      }
    }

    for (const [id, editData] of Object.entries(pendingEdits.researches)) {
      if (editData._tombstone) continue;
      const existing = getResearch(id, dataOverlayVersion);
      const compiled = existing ? { ...existing, ...editData } : editData;
      const validation = validateResearch(compiled, validResearches);
      if (!validation.valid) {
        const errorMsg = validation.errors
          .map((err) => `- ${err.field}: ${err.message}`)
          .join('\n');
        await useUIStore.getState().confirm({
          title: 'Research Validation Failed',
          message: `The research "${compiled.name || id}" has invalid properties:\n${errorMsg}`,
          confirmLabel: 'Dismiss',
          intent: 'error',
        });
        return;
      }
    }

    const validProductIds = new Set(getAllProducts(dataOverlayVersion).map((p) => p.id));
    for (const [id, editData] of Object.entries(pendingEdits.products)) {
      if (editData._tombstone) {
        validProductIds.delete(id);
      } else if (editData._isNew) {
        validProductIds.add(id);
      }
    }

    for (const [id, editData] of Object.entries(pendingEdits.recipes)) {
      if (getSpecialRecipe(id, dataOverlayVersion)) continue;
      if (editData._tombstone) continue;
      const existing = getRecipe(id, dataOverlayVersion);
      const compiled = existing ? { ...existing, ...editData } : editData;
      const validation = validateRecipe(compiled, validProductIds, validMachineIds);
      if (!validation.valid) {
        const errorMsg = validation.errors
          .map((err) => `- ${err.field}: ${err.message}`)
          .join('\n');
        await useUIStore.getState().confirm({
          title: 'Recipe Validation Failed',
          message: `The recipe "${compiled.name || id}" has invalid properties:\n${errorMsg}`,
          confirmLabel: 'Dismiss',
          intent: 'error',
        });
        return;
      }
    }

    const batch: { id: string; data: Record<string, unknown> }[] = [];

    for (const [id, editData] of Object.entries(pendingEdits.products)) {
      const dbKey = makeDataOverrideId('product', id, dataOverlayVersion);
      if (editData._tombstone) {
        const existing = getProduct(id, dataOverlayVersion);
        const snapshot = { ...(existing ?? {}), ...editData } as Record<string, unknown>;
        delete snapshot._isNew;
        batch.push({
          id: dbKey,
          data: { ...snapshot, id, version: dataOverlayVersion, _tombstone: true },
        });
      } else {
        const existing = getProduct(id, dataOverlayVersion);
        const savedData = existing
          ? { ...existing, ...editData, version: dataOverlayVersion }
          : { ...editData, version: dataOverlayVersion };

        const cleanData = { ...savedData } as Partial<Product> & {
          _isNew?: boolean;
          _tombstone?: boolean;
        };
        delete cleanData._isNew;
        delete cleanData._tombstone;
        batch.push({ id: dbKey, data: cleanData as unknown as Record<string, unknown> });
      }
    }

    for (const [id, editData] of Object.entries(pendingEdits.machines)) {
      const dbKey = makeDataOverrideId('machine', id, dataOverlayVersion);
      if (editData._tombstone) {
        const existing = getMachine(id, dataOverlayVersion);
        const snapshot = { ...(existing ?? {}), ...editData } as Record<string, unknown>;
        delete snapshot._isNew;
        batch.push({
          id: dbKey,
          data: { ...snapshot, id, version: dataOverlayVersion, _tombstone: true },
        });
      } else {
        const existing = getMachine(id, dataOverlayVersion);
        const savedData = existing
          ? { ...existing, ...editData, version: dataOverlayVersion }
          : { ...editData, version: dataOverlayVersion };

        const cleanData = { ...savedData } as Partial<Machine> & {
          _isNew?: boolean;
          _tombstone?: boolean;
        };
        delete cleanData._isNew;
        delete cleanData._tombstone;
        batch.push({ id: dbKey, data: cleanData as unknown as Record<string, unknown> });
      }
    }

    for (const [id, editData] of Object.entries(pendingEdits.researches)) {
      const dbKey = makeDataOverrideId('research', id, dataOverlayVersion);
      if (editData._tombstone) {
        const existing = getResearch(id, dataOverlayVersion);
        const snapshot = { ...(existing ?? {}), ...editData } as Record<string, unknown>;
        delete snapshot._isNew;
        batch.push({
          id: dbKey,
          data: { ...snapshot, id, version: dataOverlayVersion, _tombstone: true },
        });
      } else {
        const existing = getResearch(id, dataOverlayVersion);
        const savedData = existing
          ? { ...existing, ...editData, version: dataOverlayVersion }
          : { ...editData, version: dataOverlayVersion };

        const cleanData = { ...savedData } as Partial<Research> & {
          _isNew?: boolean;
          _tombstone?: boolean;
        };
        delete cleanData._isNew;
        delete cleanData._tombstone;
        batch.push({ id: dbKey, data: cleanData as unknown as Record<string, unknown> });
      }
    }

    for (const [id, editData] of Object.entries(pendingEdits.recipes)) {
      const isSpecial =
        !!getSpecialRecipe(id, dataOverlayVersion) ||
        isSpecialRecipeDeleted(id, dataOverlayVersion);
      if (isSpecial && !editData._tombstone) continue;
      const dbKey = makeDataOverrideId(
        isSpecial ? 'special_recipe' : 'recipe',
        id,
        dataOverlayVersion,
      );
      if (editData._tombstone) {
        const existing =
          getRecipe(id, dataOverlayVersion) ?? getDeletedRecipe(id, dataOverlayVersion);
        const snapshot = { ...(existing ?? {}), ...editData } as Record<string, unknown>;
        delete snapshot._isNew;
        batch.push({
          id: dbKey,
          data: { ...snapshot, id, version: dataOverlayVersion, _tombstone: true },
        });
      } else {
        const existing = getRecipe(id, dataOverlayVersion);
        const savedData = existing
          ? { ...existing, ...editData, version: dataOverlayVersion }
          : { ...editData, version: dataOverlayVersion };

        const cleanData = { ...savedData } as Partial<Recipe> & {
          _isNew?: boolean;
          _tombstone?: boolean;
        };
        delete cleanData._isNew;
        delete cleanData._tombstone;
        batch.push({ id: dbKey, data: cleanData as unknown as Record<string, unknown> });
      }
    }

    const success = await batchSaveDataOverrides(batch);

    if (!success) {
      await useUIStore.getState().confirm({
        title: 'Save Failed',
        message:
          'Your edits could not be saved to the database. All pending changes have been preserved — please try again.',
        confirmLabel: 'Dismiss',
        intent: 'error',
      });
      return;
    }

    await reloadDatabase();

    set((state) => ({
      pendingEdits: {
        products: {},
        machines: {},
        recipes: {},
        researches: {},
      },
      dbVersion: state.dbVersion + 1,
    }));
  },

  restoreDefaults: async (category) => {
    if (category) {
      await clearCategoryDataOverrides(category);
      if (category === 'recipes') {
        await clearCategoryDataOverrides('special_recipes');
      }
    } else {
      await clearDataOverrides();
    }

    await reloadDatabase();

    set((state) => {
      const nextPending = { ...state.pendingEdits };
      if (category) {
        nextPending[category] = {};
      } else {
        nextPending.products = {};
        nextPending.machines = {};
        nextPending.recipes = {};
        nextPending.researches = {};
      }
      return {
        pendingEdits: nextPending,
        dbVersion: state.dbVersion + 1,
      };
    });
  },
}));
