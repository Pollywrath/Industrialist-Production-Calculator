import type { ComponentType, ReactNode } from 'react';
import { Trash2, RotateCcw } from 'lucide-react';
import { getDataOverrides } from '../../../../persistence/idb';
import { useUIStore } from '../../../../stores/useUIStore';
import {
  canPerformTutorialAction,
  completeTutorialAction,
  isTutorialActive,
  useTutorialStore,
} from '../../../../stores/useTutorialStore';
import styles from '../shared/DataCrud.module.css';
import { GAME_VERSIONS, type GameVersion } from '../../../../data/gameVersions';
import { useDataStore } from '../../../../stores/useDataStore';

interface GenericDataFormShellProps {
  entityId: string | null;
  activeEntity: { id: string; name: string } | null;
  isModified: boolean;
  onRestore?: () => void | Promise<void>;
  onDelete?: () => void;
  onNameChange?: (name: string) => void;
  entityLabel: string;
  EmptyIcon: ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  children?: ReactNode;
  isReadOnly?: boolean;
  isDeleted?: boolean;
}

export function GenericDataFormShell({
  entityId,
  activeEntity,
  isModified,
  onRestore,
  onDelete,
  onNameChange,
  entityLabel,
  EmptyIcon,
  children,
  isReadOnly = false,
  isDeleted = false,
}: GenericDataFormShellProps) {
  const dataOverlayVersion = useDataStore((state) => state.dataOverlayVersion);
  const setDataOverlayVersion = useDataStore((state) => state.setDataOverlayVersion);
  const pendingEdits = useDataStore((state) => state.pendingEdits);
  const hasBlockingUnsavedEdits = [
    ...Object.values(pendingEdits.products),
    ...Object.values(pendingEdits.machines),
    ...Object.values(pendingEdits.recipes),
    ...Object.values(pendingEdits.researches),
  ].some((entry) => !entry._isNew);

  const versionPicker = (
    <div className={styles['form-version-control']}>
      <label className={styles['form-label']} htmlFor="data-entry-game-version">
        View / edit version
      </label>
      <select
        id="data-entry-game-version"
        className={styles['form-version-select']}
        value={dataOverlayVersion}
        disabled={hasBlockingUnsavedEdits}
        onChange={(event) => setDataOverlayVersion(event.target.value as GameVersion)}
      >
        {GAME_VERSIONS.map((version) => (
          <option key={version.id} value={version.id}>
            {version.label}
          </option>
        ))}
      </select>
    </div>
  );

  const entityKey =
    entityLabel === 'Product'
      ? 'product'
      : entityLabel === 'Machine'
        ? 'machine'
        : entityLabel === 'Recipe' || entityLabel === 'Special Recipe'
          ? 'recipe'
          : 'research';

  const handleNameChange = (name: string) => {
    const field = `${entityKey}.name`;
    if (isTutorialActive()) {
      const action = useTutorialStore.getState().getCurrentStep()?.action;
      if (action?.type !== 'data-field' || action.field !== field) return;
    }
    onNameChange?.(name);
    completeTutorialAction({ type: 'data-field', field, value: name });
  };

  const handleRestore = async () => {
    if (!entityId) return;
    if (
      isTutorialActive() &&
      !canPerformTutorialAction({ type: 'data-restore', entity: entityKey, id: entityId })
    ) {
      return;
    }
    await onRestore?.();
    if (isTutorialActive()) {
      try {
        const dataOverrides = await getDataOverrides();
        completeTutorialAction({
          type: 'data-restore',
          entity: entityKey,
          id: entityId,
          dataOverrides,
        });
      } catch (error) {
        const detail =
          error instanceof Error ? error.message : 'Custom database overrides could not be read.';
        await useUIStore.getState().confirm({
          title: 'TUTORIAL COULD NOT CONTINUE',
          message: `${detail}\n\nThe restore action may have completed, but the tutorial step could not be recorded.`,
          confirmLabel: 'OK',
          showCancel: false,
          intent: 'error',
        });
      }
    }
  };

  const handleDelete = () => {
    if (isTutorialActive()) return;
    onDelete?.();
  };

  const emptyState = (
    <div className={styles['empty-detail']}>
      <EmptyIcon className={styles['empty-icon']} size={40} strokeWidth={1} />
      <div className={styles['empty-title']}>No {entityLabel} Selected</div>
      <div className={styles['empty-desc']}>
        Select a {entityLabel.toLowerCase()} from the master index list on the left to view or edit
        its parameters, or click the plus button to create a new custom {entityLabel.toLowerCase()}.
      </div>
    </div>
  );

  if (!entityId) {
    return emptyState;
  }

  if (!activeEntity) {
    return (
      <div className={styles['detail-pane']}>
        <div className={styles['editor-form']}>
          <div className={styles['form-header']}>
            <div className={styles['form-title']}>{entityLabel} Specification</div>
            {versionPicker}
          </div>
          <div className={styles['form-body']}>
            {isDeleted ? (
              <div className={styles['missing-version-entry']}>
                This entry is deleted in V{dataOverlayVersion}. It is kept here so you can return it
                to this version.
                {onRestore && (
                  <button className={styles['btn-restore']} onClick={() => void handleRestore()}>
                    <RotateCcw size={14} />
                    Return Deleted Entry
                  </button>
                )}
              </div>
            ) : (
              <div className={styles['missing-version-entry']}>
                This entry is not defined in V{dataOverlayVersion}. Choose another version to view
                it.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles['detail-pane']}>
      <div className={styles['editor-form']}>
        <div className={styles['form-header']}>
          <div className={styles['form-title']}>{entityLabel} Specification</div>
          {versionPicker}
        </div>

        <div className={styles['form-body']}>
          <div className={styles['form-group']}>
            <label className={styles['form-label']}>Unique ID</label>
            <input
              type="text"
              className={styles['form-input-readonly']}
              value={activeEntity.id}
              disabled
              title="ID is generated automatically and cannot be changed"
            />
          </div>

          <div className={styles['form-group']}>
            <label className={styles['form-label']}>{entityLabel} Name</label>
            <input
              type="text"
              className={isReadOnly ? styles['form-input-readonly'] : styles['form-input']}
              value={activeEntity.name || ''}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder={`e.g. New ${entityLabel}`}
              maxLength={64}
              disabled={isReadOnly}
              data-tutorial-data-field={`${entityKey}.name`}
            />
          </div>

          {children}

          {(onRestore || onDelete) && (
            <div className={styles['form-actions']}>
              {(isModified || isDeleted) && onRestore ? (
                <button
                  className={styles['btn-restore']}
                  onClick={() => void handleRestore()}
                  title={
                    isDeleted
                      ? 'Return this entry to the selected version'
                      : 'Restore this entry back to its baseline default configuration'
                  }
                  data-tutorial-data-restore={`${entityKey}:${entityId}`}
                >
                  <RotateCcw size={14} />
                  {isDeleted ? 'Return Deleted Entry' : 'Restore Baseline Defaults'}
                </button>
              ) : onDelete ? (
                <button
                  className={styles['btn-delete']}
                  onClick={handleDelete}
                  title={`Delete Custom ${entityLabel}`}
                >
                  <Trash2 size={14} />
                  Delete {entityLabel} Record
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
