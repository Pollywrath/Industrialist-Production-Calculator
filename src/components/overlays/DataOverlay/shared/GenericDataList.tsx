import { Search, Plus, X, RotateCcw } from 'lucide-react';
import { VirtualList } from '../../../shared/VirtualList';
import {
  hasProductOverride,
  hasMachineOverride,
  hasResearchOverride,
  isBaselineProduct,
  isBaselineMachine,
  isBaselineResearch,
} from '../../../../data/lookup';
import type { Product, Machine, Research } from '../../../../types/data';
import { useDataStore, overlayPendingEdit } from '../../../../stores/useDataStore';
import {
  getAllVersionedMachines,
  getAllVersionedProducts,
  getAllVersionedResearches,
} from '../../../../data/versionedDataEntries';
import {
  canPerformTutorialAction,
  completeTutorialAction,
  isTutorialActive,
  useTutorialStore,
} from '../../../../stores/useTutorialStore';
import styles from '../shared/DataCrud.module.css';

interface GenericDataListProps {
  type: 'product' | 'machine' | 'research';
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

type DataEntity = Product | Machine | Research;

export function GenericDataList({ type, selectedId, onSelect }: GenericDataListProps) {
  const pendingEdits = useDataStore((s) => s.pendingEdits);
  const searchQuery = useDataStore((s) => s.searchQuery);
  const setSearchQuery = useDataStore((s) => s.setSearchQuery);
  const customOnly = useDataStore((s) => s.customOnly);
  const setCustomOnly = useDataStore((s) => s.setCustomOnly);
  const addProduct = useDataStore((s) => s.addProduct);
  const addMachine = useDataStore((s) => s.addMachine);
  const addResearch = useDataStore((s) => s.addResearch);
  const restoreProductDefault = useDataStore((s) => s.restoreProductDefault);
  const restoreMachineDefault = useDataStore((s) => s.restoreMachineDefault);
  const restoreResearchDefault = useDataStore((s) => s.restoreResearchDefault);
  const dbVersion = useDataStore((s) => s.dbVersion);
  const gameVersion = useDataStore((s) => s.dataOverlayVersion);

  const baseline =
    dbVersion !== -1
      ? type === 'product'
        ? getAllVersionedProducts(gameVersion)
        : type === 'machine'
          ? getAllVersionedMachines(gameVersion)
          : getAllVersionedResearches(gameVersion)
      : [];

  const pendingSubset =
    type === 'product'
      ? pendingEdits.products
      : type === 'machine'
        ? pendingEdits.machines
        : pendingEdits.researches;

  const compiledItems = baseline
    .map(({ entry, effectiveVersion, deleted }) => {
      const pending =
        effectiveVersion === gameVersion
          ? (pendingSubset[entry.id] as
              | (Partial<typeof entry> & { _tombstone?: boolean; _isNew?: boolean })
              | undefined)
          : undefined;
      const item = pending?._tombstone ? entry : overlayPendingEdit(entry, pending);
      return item
        ? {
            entry: item as DataEntity,
            effectiveVersion,
            deleted: !!deleted || !!pending?._tombstone,
          }
        : null;
    })
    .filter(
      (
        item,
      ): item is {
        entry: DataEntity;
        effectiveVersion: typeof gameVersion;
        deleted: boolean;
      } => item !== null,
    );

  const newItems = Object.values(pendingSubset).filter(
    (item) => item._isNew && !item._tombstone,
  ) as DataEntity[];
  compiledItems.push(
    ...newItems.map((entry) => ({ entry, effectiveVersion: gameVersion, deleted: false })),
  );

  let displayItems = compiledItems;
  if (customOnly) {
    displayItems = compiledItems.filter(({ entry: item, effectiveVersion, deleted }) => {
      if (deleted) return true;
      const isSavedNew =
        type === 'product'
          ? !isBaselineProduct(item.id, effectiveVersion)
          : type === 'machine'
            ? !isBaselineMachine(item.id, effectiveVersion)
            : !isBaselineResearch(item.id, effectiveVersion);
      const pending = effectiveVersion === gameVersion ? pendingSubset[item.id] : undefined;
      const isNew = !!(pending?._isNew || isSavedNew);
      const isPending = !!(pending && !pending._isNew && !pending._tombstone);
      const isModified =
        dbVersion !== -1
          ? type === 'product'
            ? !isSavedNew && hasProductOverride(item.id, effectiveVersion)
            : type === 'machine'
              ? !isSavedNew && hasMachineOverride(item.id, effectiveVersion)
              : !isSavedNew && hasResearchOverride(item.id, effectiveVersion)
          : false;
      return isNew || isPending || isModified;
    });
  }

  const query = searchQuery.toLowerCase().trim();
  const filteredItems = displayItems.filter((item) => {
    if (!query) return true;
    return (
      item.entry.id.toLowerCase().includes(query) || item.entry.name.toLowerCase().includes(query)
    );
  });

  filteredItems.sort((a, b) => {
    if (a.deleted !== b.deleted) return a.deleted ? 1 : -1;
    return a.entry.id.localeCompare(b.entry.id);
  });

  const handleAddNew = () => {
    if (isTutorialActive() && !canPerformTutorialAction({ type: 'data-add', entity: type })) {
      return;
    }
    const newId =
      type === 'product'
        ? addProduct('New Product')
        : type === 'machine'
          ? addMachine('New Machine')
          : addResearch('New Research');
    onSelect(newId);
    completeTutorialAction({ type: 'data-add', entity: type, id: newId });
  };

  const handleSearchChange = (value: string) => {
    if (isTutorialActive()) {
      const action = useTutorialStore.getState().getCurrentStep()?.action;
      if (action?.type !== 'data-search' || action.entity !== type) return;
    }
    setSearchQuery(value);
    completeTutorialAction({ type: 'data-search', entity: type, query: value });
  };

  const handleSelect = (id: string) => {
    if (
      isTutorialActive() &&
      !canPerformTutorialAction({ type: 'data-select', entity: type, id })
    ) {
      return;
    }
    onSelect(id);
    completeTutorialAction({ type: 'data-select', entity: type, id });
  };

  const labelPlural =
    type === 'product' ? 'products' : type === 'machine' ? 'machines' : 'researches';
  const labelSingle = type === 'product' ? 'Product' : type === 'machine' ? 'Machine' : 'Research';
  const restoreDeleted =
    type === 'product'
      ? restoreProductDefault
      : type === 'machine'
        ? restoreMachineDefault
        : restoreResearchDefault;

  return (
    <div className={styles['sidebar-pane']}>
      <div className={styles['sidebar-filter-header']}>
        <label className={styles['sidebar-filter-label']}>
          <input
            type="checkbox"
            className={styles['form-checkbox']}
            checked={customOnly}
            onChange={(e) => {
              if (isTutorialActive()) return;
              setCustomOnly(e.target.checked);
            }}
          />
          <span>Show Custom Only</span>
        </label>
      </div>
      <div className={styles['sidebar-toolbar']}>
        <div className={styles['search-box']}>
          <Search className={styles['search-icon']} size={14} />
          <input
            type="text"
            className={styles['search-input']}
            placeholder={`Search ${labelPlural}...`}
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            data-tutorial-data-search={type}
          />
          {searchQuery && (
            <button
              className={styles['search-clear']}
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
          className={styles['btn-add']}
          onClick={handleAddNew}
          title={`Add Custom ${labelSingle}`}
          data-tutorial-data-add={type}
        >
          <Plus size={16} />
        </button>
      </div>

      <div className={styles['list-viewport']}>
        <VirtualList
          items={filteredItems}
          itemHeight={44}
          height={460}
          getKey={(item) => item.entry.id}
        >
          {({ entry: item, effectiveVersion, deleted }) => {
            const isSelected = selectedId === item.id;
            const pending = effectiveVersion === gameVersion ? pendingSubset[item.id] : undefined;
            const isSavedNew =
              type === 'product'
                ? !isBaselineProduct(item.id, effectiveVersion)
                : type === 'machine'
                  ? !isBaselineMachine(item.id, effectiveVersion)
                  : !isBaselineResearch(item.id, effectiveVersion);
            const isNew = !deleted && !!(pending?._isNew || isSavedNew);
            const isPending = !!(pending && !pending._isNew && !pending._tombstone);
            const isModified =
              !deleted && dbVersion !== -1
                ? type === 'product'
                  ? !isSavedNew && hasProductOverride(item.id, effectiveVersion)
                  : type === 'machine'
                    ? !isSavedNew && hasMachineOverride(item.id, effectiveVersion)
                    : !isSavedNew && hasResearchOverride(item.id, effectiveVersion)
                : false;
            return (
              <div
                className={`${styles['list-item']} ${isSelected ? styles['is-selected'] : ''}`}
                data-new={isNew ? 'true' : undefined}
                data-modified={isModified ? 'true' : undefined}
                data-pending={isPending ? 'true' : undefined}
                data-deleted={deleted ? 'true' : undefined}
                data-tutorial-data-row={`${type}:${item.id}`}
                onClick={() => handleSelect(item.id)}
              >
                <div className={styles['item-row-header']}>
                  <div className={styles['item-name']}>{item.name}</div>
                  {isNew && <span className={styles['badge-new']}>New</span>}
                  {isPending && <span className={styles['badge-pending']}>Pending</span>}
                  {isModified && !isPending && (
                    <span className={styles['badge-modified']}>Edited</span>
                  )}
                  {deleted && <span className={styles['badge-deleted']}>Deleted</span>}
                  {deleted && (
                    <button
                      className={styles['btn-return-deleted']}
                      title={`Return ${labelSingle.toLowerCase()} in V${gameVersion}`}
                      aria-label={`Return ${item.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        void restoreDeleted(item.id);
                      }}
                    >
                      <RotateCcw size={12} />
                    </button>
                  )}
                  <span className={styles['badge-version']}>
                    V{deleted ? gameVersion : (item.version ?? effectiveVersion)}
                  </span>
                </div>
                <div className={styles['item-meta'] || ''}>
                  <div className={styles['item-id']}>{item.id}</div>
                </div>
              </div>
            );
          }}
        </VirtualList>
      </div>
    </div>
  );
}
