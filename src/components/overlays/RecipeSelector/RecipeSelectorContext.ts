import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand';
import type { HandleDataType, Recipe } from '../../../types/data';
import { getSpecialRecipe } from '../../../data/registry';
import { useGlobalSettingsStore } from '../../../stores/useGlobalSettingsStore';
import { classifyRecipeForProduct, matchesRecipeSelectorFilters } from './recipeFilter';
import { matchesRecipeSelectorConnection } from './recipeSelectorConfiguration';

export interface RecipeSelectorState {
  stage: 'select' | 'recipes';
  selectedId: string | null;
  activeTab: 'product' | 'machine';
  searchQuery: string;
  debouncedSearch: string;
  productSortField: 'name' | 'sell_price' | 'rp_multiplier';
  productSortOrder: 'asc' | 'desc';
  machineSortField: 'name' | 'cost';
  machineSortOrder: 'asc' | 'desc';
  productTypeFilter: 'All' | 'Item' | 'Fluid';
  machineTierFilter: string;
  machineCategoryFilter: string;
  machineSubcategoryFilter: string;
  filterProducers: boolean;
  filterConsumers: boolean;
  filterSellTrash: boolean;
  filterHeatPower: boolean;

  setActiveTab: (tab: 'product' | 'machine') => void;
  setSearchQuery: (query: string) => void;
  setProductTypeFilter: (filter: 'All' | 'Item' | 'Fluid') => void;
  setMachineTierFilter: (filter: string) => void;
  setMachineCategoryFilter: (filter: string) => void;
  setMachineSubcategoryFilter: (filter: string) => void;
  setFilterProducers: (val: boolean) => void;
  setFilterConsumers: (val: boolean) => void;
  setFilterSellTrash: (val: boolean) => void;
  setFilterHeatPower: (val: boolean) => void;

  handleProductSort: (field: 'name' | 'sell_price' | 'rp_multiplier') => void;
  handleMachineSort: (field: 'name' | 'cost') => void;
  handleSelectItem: (id: string) => void;
  handleBack: () => void;
  clearSearch: () => void;
}

export const RecipeSelectorContext = createContext<StoreApi<RecipeSelectorState> | undefined>(
  undefined,
);

export function useRecipeSelectorStore<T>(selector: (state: RecipeSelectorState) => T): T {
  const store = useContext(RecipeSelectorContext);
  if (!store) {
    throw new Error('useRecipeSelectorStore must be used within a RecipeSelectorProvider');
  }
  return useStore(store, selector);
}

import { useShallow } from 'zustand/react/shallow';

export interface UseRecipeSelectorFiltersParams {
  recipes: Recipe[];
  preselectedProductId?: string | null;
  preselectedSourceSide?: 'input' | 'output' | null;
  preselectedHandleType?: HandleDataType | '' | null;
  requestedRate?: number | null;
}

export function useRecipeSelectorFilters({
  recipes,
  preselectedProductId = null,
  preselectedSourceSide = null,
  preselectedHandleType = null,
  requestedRate = null,
}: UseRecipeSelectorFiltersParams) {
  const s = useRecipeSelectorStore(
    useShallow((state) => ({
      selectedId: state.selectedId,
      stage: state.stage,
      activeTab: state.activeTab,
      filterProducers: state.filterProducers,
      filterConsumers: state.filterConsumers,
      filterSellTrash: state.filterSellTrash,
      filterHeatPower: state.filterHeatPower,
      setFilterProducers: state.setFilterProducers,
      setFilterConsumers: state.setFilterConsumers,
      setFilterSellTrash: state.setFilterSellTrash,
      setFilterHeatPower: state.setFilterHeatPower,
      handleBack: state.handleBack,
    })),
  );

  const gameVersion = useGlobalSettingsStore((state) => state.settings.gameVersion);

  let matchingRecipes: Recipe[] = [];
  if (s.selectedId && s.stage === 'recipes') {
    if (s.activeTab === 'product') {
      const selectedProductId = s.selectedId;

      matchingRecipes = recipes.filter((r) => {
        const specialRecipe = getSpecialRecipe(r.id, gameVersion);
        const classification = classifyRecipeForProduct(
          r,
          specialRecipe,
          selectedProductId,
          preselectedHandleType,
        );
        return matchesRecipeSelectorFilters(classification, s);
      });
    } else {
      matchingRecipes = recipes.filter((r) => r.machine_id === s.selectedId);
      if (preselectedProductId && preselectedSourceSide) {
        matchingRecipes = matchingRecipes.filter((r) => {
          const specialRecipe = getSpecialRecipe(r.id, gameVersion);
          return matchesRecipeSelectorConnection(
            r,
            specialRecipe,
            preselectedProductId,
            preselectedSourceSide,
            preselectedHandleType,
            requestedRate,
            gameVersion,
          );
        });
      }
    }
  }

  return {
    ...s,
    matchingRecipes,
  };
}
