import { useState } from 'react';
import { Search, Plus, X, ChevronRight, ChevronDown, RotateCcw } from 'lucide-react';
import { VirtualList } from '../../../shared/VirtualList';
import { getAllMachines, isBaselineRecipe, hasRecipeOverride } from '../../../../data/lookup';
import { buildVirtualModularMachines } from '../../../../utils/modularMachineFactory';
import type { Recipe } from '../../../../types/data';
import { useDataStore, overlayPendingEdit } from '../../../../stores/useDataStore';
import type { GameVersion } from '../../../../data/gameVersions';
import { getAllVersionedRecipes } from '../../../../data/versionedDataEntries';
import {
  canPerformTutorialAction,
  completeTutorialAction,
  isTutorialActive,
  useTutorialStore,
} from '../../../../stores/useTutorialStore';
import crudStyles from '../shared/DataCrud.module.css';
import styles from './RecipesTab.module.css';

interface RecipesListProps {
  selectedRecipeId: string | null;
  onSelectRecipe: (id: string | null) => void;
}

interface RecipeVirtualItem {
  key: string;
  type: 'machine' | 'recipe';
  id: string;
  name: string;
  machineId?: string;
  recipe?: Recipe;
  effectiveVersion?: GameVersion;
  isExpanded?: boolean;
  recipeCount?: number;
  deleted?: boolean;
  deletedGroup?: boolean;
}

export function RecipesList({ selectedRecipeId, onSelectRecipe }: RecipesListProps) {
  const pendingEdits = useDataStore((s) => s.pendingEdits);
  const searchQuery = useDataStore((s) => s.searchQuery);
  const setSearchQuery = useDataStore((s) => s.setSearchQuery);
  const customOnly = useDataStore((s) => s.customOnly);
  const setCustomOnly = useDataStore((s) => s.setCustomOnly);
  const addRecipe = useDataStore((s) => s.addRecipe);
  const restoreRecipeDefault = useDataStore((s) => s.restoreRecipeDefault);
  const dbVersion = useDataStore((s) => s.dbVersion);
  const gameVersion = useDataStore((s) => s.dataOverlayVersion);

  const [expandedMachines, setExpandedMachines] = useState<Set<string>>(new Set());

  const toggleMachineExpanded = (groupKey: string) => {
    if (isTutorialActive()) return;
    setExpandedMachines((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) {
        next.delete(groupKey);
      } else {
        next.add(groupKey);
      }
      return next;
    });
  };

  const handleAddNew = () => {
    if (isTutorialActive() && !canPerformTutorialAction({ type: 'data-add', entity: 'recipe' })) {
      return;
    }
    const newId = addRecipe('New Recipe');
    setExpandedMachines((prev) => {
      const next = new Set(prev);
      next.add(`${gameVersion}:m_assembler`);
      return next;
    });
    onSelectRecipe(newId);
    completeTutorialAction({ type: 'data-add', entity: 'recipe', id: newId });
  };

  const handleSearchChange = (value: string) => {
    if (isTutorialActive()) {
      const action = useTutorialStore.getState().getCurrentStep()?.action;
      if (action?.type !== 'data-search' || action.entity !== 'recipe') return;
    }
    setSearchQuery(value);
    completeTutorialAction({ type: 'data-search', entity: 'recipe', query: value });
  };

  const handleRecipeSelect = (id: string) => {
    if (
      isTutorialActive() &&
      !canPerformTutorialAction({ type: 'data-select', entity: 'recipe', id })
    ) {
      return;
    }
    onSelectRecipe(id);
    completeTutorialAction({ type: 'data-select', entity: 'recipe', id });
  };

  const compiledRecipes: {
    recipe: Recipe;
    effectiveVersion: GameVersion;
    deleted: boolean;
  }[] = [];
  if (dbVersion !== -1) {
    const pendingRecipes = pendingEdits.recipes;

    for (const { entry, effectiveVersion, deleted } of getAllVersionedRecipes(gameVersion)) {
      const pending = effectiveVersion === gameVersion ? pendingRecipes[entry.id] : undefined;
      const recipe = pending?._tombstone ? entry : overlayPendingEdit(entry, pending);
      if (recipe) {
        compiledRecipes.push({
          recipe,
          effectiveVersion,
          deleted: !!deleted || !!pending?._tombstone,
        });
      }
    }

    const newItems = Object.values(pendingRecipes).filter(
      (item) => item._isNew && !item._tombstone,
    ) as Recipe[];
    compiledRecipes.push(
      ...newItems.map((recipe) => ({ recipe, effectiveVersion: gameVersion, deleted: false })),
    );
  }

  let displayRecipes = compiledRecipes;
  if (customOnly) {
    displayRecipes = compiledRecipes.filter(({ recipe, effectiveVersion, deleted }) => {
      if (deleted) return true;
      const pending =
        effectiveVersion === gameVersion ? pendingEdits.recipes[recipe.id] : undefined;
      const isSavedNew = !isBaselineRecipe(recipe.id, effectiveVersion);
      const isNew = !!(pending?._isNew || isSavedNew);
      const isPending = !!(pending && !pending._isNew && !pending._tombstone);
      const isModified = isSavedNew ? false : hasRecipeOverride(recipe.id, effectiveVersion);
      return isNew || isPending || isModified;
    });
  }

  const virtualItems: RecipeVirtualItem[] = [];
  const query = searchQuery.toLowerCase().trim();
  const deletedRecipes = displayRecipes.filter(({ deleted }) => deleted);
  const visibleRecipes = displayRecipes.filter(({ deleted }) => !deleted);
  const recipeGroups = new Map<
    string,
    {
      version: GameVersion;
      machineId: string;
      machineName: string;
      recipes: { recipe: Recipe; effectiveVersion: GameVersion }[];
    }
  >();
  const machineNamesByVersion = new Map<GameVersion, Map<string, string>>();

  const getMachineNames = (version: GameVersion) => {
    const cached = machineNamesByVersion.get(version);
    if (cached) return cached;
    const machines = getAllMachines(version);
    const virtuals = buildVirtualModularMachines(machines, version);
    const names = new Map([...machines, ...virtuals].map((machine) => [machine.id, machine.name]));
    machineNamesByVersion.set(version, names);
    return names;
  };

  const selectedMachines = getAllMachines(gameVersion);
  const selectedVirtualMachines = buildVirtualModularMachines(selectedMachines, gameVersion);
  const selectedMachineNames = new Map(
    [...selectedMachines, ...selectedVirtualMachines].map((machine) => [machine.id, machine.name]),
  );
  for (const [machineId, machineName] of selectedMachineNames) {
    recipeGroups.set(machineId, {
      version: gameVersion,
      machineId,
      machineName,
      recipes: [],
    });
  }

  visibleRecipes.forEach(({ recipe, effectiveVersion }) => {
    const mId = recipe.machine_id || 'unassigned';
    let group = recipeGroups.get(mId);
    if (!group) {
      const machineName =
        mId === 'unassigned'
          ? 'Unassigned / Other'
          : (getMachineNames(gameVersion).get(mId) ??
            getMachineNames(effectiveVersion).get(mId) ??
            mId);
      group = { version: gameVersion, machineId: mId, machineName, recipes: [] };
      recipeGroups.set(mId, group);
    }
    group.recipes.push({ recipe, effectiveVersion });
  });

  recipeGroups.forEach((group) => {
    group.recipes.sort((a, b) => a.recipe.name.localeCompare(b.recipe.name));
  });

  const sortedGroups = Array.from(recipeGroups.entries()).sort(([, a], [, b]) => {
    if (a.machineId === 'unassigned') return 1;
    if (b.machineId === 'unassigned') return -1;
    return a.machineName.localeCompare(b.machineName);
  });

  sortedGroups.forEach(([, group]) => {
    const groupKey = `${group.version}:${group.machineId}`;
    const machineRecipes = group.recipes;

    const machineMatches =
      group.machineName.toLowerCase().includes(query) ||
      group.machineId.toLowerCase().includes(query);

    const matchedRecipes = machineRecipes.filter(
      ({ recipe }) =>
        recipe.name.toLowerCase().includes(query) || recipe.id.toLowerCase().includes(query),
    );

    if (query && !machineMatches && matchedRecipes.length === 0) {
      return;
    }

    const isExpanded = query ? true : expandedMachines.has(groupKey);

    virtualItems.push({
      key: `machine-${groupKey}`,
      type: 'machine',
      id: group.machineId,
      name: group.machineName,
      effectiveVersion: group.version,
      isExpanded,
      recipeCount: machineRecipes.length,
    });

    if (isExpanded) {
      const recipesToShow = query ? matchedRecipes : machineRecipes;
      recipesToShow.forEach(({ recipe, effectiveVersion }) => {
        virtualItems.push({
          key: `recipe-${group.version}-${recipe.id}`,
          type: 'recipe',
          id: recipe.id,
          name: recipe.name,
          machineId: group.machineId,
          recipe,
          effectiveVersion,
        });
      });
    }
  });

  const matchingDeletedRecipes = deletedRecipes
    .filter(
      ({ recipe }) =>
        !query ||
        recipe.name.toLowerCase().includes(query) ||
        recipe.id.toLowerCase().includes(query),
    )
    .sort((a, b) => a.recipe.name.localeCompare(b.recipe.name));
  if (matchingDeletedRecipes.length > 0) {
    virtualItems.push({
      key: `deleted-header-${gameVersion}`,
      type: 'machine',
      id: '__deleted__',
      name: `Deleted in V${gameVersion}`,
      effectiveVersion: gameVersion,
      isExpanded: true,
      recipeCount: matchingDeletedRecipes.length,
      deletedGroup: true,
    });
    for (const { recipe } of matchingDeletedRecipes) {
      virtualItems.push({
        key: `deleted-recipe-${gameVersion}-${recipe.id}`,
        type: 'recipe',
        id: recipe.id,
        name: recipe.name,
        recipe,
        effectiveVersion: gameVersion,
        deleted: true,
      });
    }
  }

  return (
    <div className={crudStyles['sidebar-pane']}>
      <div className={crudStyles['sidebar-filter-header']}>
        <label className={crudStyles['sidebar-filter-label']}>
          <input
            type="checkbox"
            className={crudStyles['form-checkbox']}
            checked={customOnly}
            onChange={(e) => {
              if (isTutorialActive()) return;
              setCustomOnly(e.target.checked);
            }}
          />
          <span>Show Custom Only</span>
        </label>
      </div>
      <div className={crudStyles['sidebar-toolbar']}>
        <div className={crudStyles['search-box']}>
          <Search className={crudStyles['search-icon']} size={14} />
          <input
            type="text"
            className={crudStyles['search-input']}
            placeholder="Search recipes or machines..."
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            data-tutorial-data-search="recipe"
          />
          {searchQuery && (
            <button
              className={crudStyles['search-clear']}
              onClick={() => {
                if (isTutorialActive()) return;
                setSearchQuery('');
              }}
              title="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <button
          className={crudStyles['btn-add']}
          onClick={handleAddNew}
          title="Add Custom Recipe"
          data-tutorial-data-add="recipe"
        >
          <Plus size={16} />
        </button>
      </div>

      <div className={crudStyles['list-viewport']}>
        <VirtualList<RecipeVirtualItem>
          items={virtualItems}
          itemHeight={36}
          height={460}
          getKey={(item) => item.key}
        >
          {(item) => {
            if (item.type === 'machine') {
              if (item.deletedGroup) {
                return (
                  <div className={styles['machine-header-row']} data-deleted="true">
                    <div className={styles['machine-header-left']}>
                      <ChevronDown size={12} />
                      <span className={styles['machine-name-label']}>{item.name}</span>
                    </div>
                    <span className={styles['machine-recipe-count']}>({item.recipeCount})</span>
                  </div>
                );
              }
              return (
                <div
                  className={styles['machine-header-row']}
                  onClick={() => toggleMachineExpanded(`${item.effectiveVersion}:${item.id}`)}
                >
                  <div className={styles['machine-header-left']}>
                    {item.isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <span className={styles['machine-name-label']}>{item.name}</span>
                  </div>
                  <span className={styles['machine-recipe-count']}>({item.recipeCount})</span>
                </div>
              );
            }

            const recipe = item.recipe!;
            const effectiveVersion = item.effectiveVersion!;
            const pending =
              effectiveVersion === gameVersion ? pendingEdits.recipes[recipe.id] : undefined;
            const isSelected = selectedRecipeId === recipe.id;
            const isSavedNew = !isBaselineRecipe(recipe.id, effectiveVersion);
            const deleted = !!item.deleted;
            const isNew = !deleted && !!(pending?._isNew || isSavedNew);
            const isPending = !!(pending && !pending._isNew && !pending._tombstone);
            const isModified =
              !deleted && !isSavedNew && hasRecipeOverride(recipe.id, effectiveVersion);
            return (
              <div
                className={`${styles['recipe-item-row']} ${isSelected ? styles['is-selected'] : ''}`}
                data-new={isNew ? 'true' : undefined}
                data-modified={isModified ? 'true' : undefined}
                data-pending={isPending ? 'true' : undefined}
                data-deleted={deleted ? 'true' : undefined}
                data-tutorial-data-row={`recipe:${recipe.id}`}
                onClick={() => handleRecipeSelect(recipe.id)}
              >
                <div className={styles['recipe-row-left']}>
                  <span className={styles['recipe-name']}>{recipe.name}</span>
                  {isNew && <span className={crudStyles['badge-new']}>New</span>}
                  {isPending && <span className={crudStyles['badge-pending']}>Pending</span>}
                  {isModified && !isPending && (
                    <span className={crudStyles['badge-modified']}>Edited</span>
                  )}
                  {deleted && <span className={crudStyles['badge-deleted']}>Deleted</span>}
                  {deleted && (
                    <button
                      className={crudStyles['btn-return-deleted']}
                      title={`Return recipe in V${gameVersion}`}
                      aria-label={`Return ${recipe.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        void restoreRecipeDefault(recipe.id);
                      }}
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                  <span className={crudStyles['badge-version']}>
                    V{deleted ? gameVersion : (recipe.version ?? effectiveVersion)}
                  </span>
                </div>
                <span className={styles['recipe-id']}>{recipe.id}</span>
              </div>
            );
          }}
        </VirtualList>
      </div>
    </div>
  );
}
