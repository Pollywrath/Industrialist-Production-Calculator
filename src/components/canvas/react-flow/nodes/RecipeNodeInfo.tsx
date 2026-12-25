import { Ellipsis, Gauge, LockKeyhole } from 'lucide-react';
import type { Recipe } from '../../../../types/data';
import type { MachineCountConstraint } from '../../../../types/nodes';
import { useUIStore, getEffectiveToggleId } from '../../../../stores/useUIStore';
import { getSpecialRecipe } from '../../../../data/registry';
import { getNormalizedCycleTime } from '../../../../utils/recipeComputation';
import {
  formatPollution,
  formatTime,
  formatMachineCount,
  formatTemperature,
} from '../../../../utils/unitFormatting';
import { formatRecipePowerLine } from '../../../../utils/recipePower';
import {
  canPerformTutorialAction,
  completeTutorialAction,
  isTutorialActive,
} from '../../../../stores/useTutorialStore';
import styles from './RecipeNode.module.css';
import type { GameVersion } from '../../../../data/gameVersions';

interface RecipeNodeInfoProps {
  recipe: Recipe | undefined;
  recipeId?: string;
  machineName: string;
  machineCount: number;
  onOpenEditor: () => void;
  receivedTemp?: number | null;
  machineTier?: number;
  isTarget?: boolean;
  machineCountConstraint?: MachineCountConstraint;
  nodeId: string;
  gameVersion?: GameVersion;
  currentGameVersion: GameVersion;
  canUpdateVersion: boolean;
  onUpdateVersion: () => void;
  needsVersionMigration?: boolean;
  canOpenEditor?: boolean;
}

export function RecipeNodeInfo({
  recipe,
  recipeId,
  machineName,
  machineCount,
  onOpenEditor,
  receivedTemp,
  machineTier = 1,
  isTarget = false,
  machineCountConstraint,
  nodeId,
  gameVersion,
  currentGameVersion,
  canUpdateVersion,
  onUpdateVersion,
  needsVersionMigration,
  canOpenEditor = true,
}: RecipeNodeInfoProps) {
  const rateMode = useUIStore((s) => s.rateMode);
  const displayCycleTime = recipe ? getNormalizedCycleTime(recipe.cycle_time, rateMode) : 0;
  const sr = recipe ? getSpecialRecipe(recipe.id, gameVersion) : undefined;
  const pollutionMultiplier = sr?.pollutionIndependentOfMachineCount ? 1 : machineCount;

  const handleBtnClick = (e: React.MouseEvent) => {
    const isDeleteMode = getEffectiveToggleId(useUIStore.getState()) === 'delete_mode';
    if (isDeleteMode) {
      return;
    }
    e.stopPropagation();
    if (isTutorialActive()) {
      if (!canPerformTutorialAction({ type: 'node-editor-open', nodeId })) return;
      onOpenEditor();
      completeTutorialAction({ type: 'node-editor-open', nodeId });
      return;
    }
    onOpenEditor();
  };

  const displayName = recipe?.name || recipeId || 'Unknown Recipe';
  const showUpdateBadge = gameVersion !== currentGameVersion && needsVersionMigration;
  const titleClassName = [
    styles['recipe-node-info__title'],
    showUpdateBadge && isTarget
      ? styles['recipe-node-info__title--target-and-update']
      : isTarget
        ? styles['recipe-node-info__title--right-badge']
        : '',
  ]
    .filter(Boolean)
    .join(' ');
  const constraintLabel = machineCountConstraint
    ? `Machine count ${machineCountConstraint.kind === 'locked' ? 'locked' : 'capped'} at ${formatMachineCount(machineCountConstraint.value)}`
    : undefined;

  return (
    <div className={styles['recipe-node-info']}>
      <div className={styles['recipe-node-info__badges']}>
        {isTarget && <div className={styles['recipe-node-info__target-badge']}>TARGET</div>}
        {showUpdateBadge && (
          <button
            type="button"
            className={`${styles['recipe-node-info__migration-badge']} nodrag`}
            title={
              canUpdateVersion
                ? `Update this recipe node to V${currentGameVersion}.`
                : 'This recipe is not available in the selected game version.'
            }
            aria-label={`Update recipe node to V${currentGameVersion}`}
            disabled={!canUpdateVersion}
            onClick={(event) => {
              event.stopPropagation();
              if (canUpdateVersion) onUpdateVersion();
            }}
          >
            <span aria-hidden="true">↻</span>
          </button>
        )}
      </div>
      {receivedTemp !== undefined && receivedTemp !== null && (
        <div className={styles['recipe-node-info__temp-badge-anchor']}>
          <div className={styles['recipe-node-info__temp-badge']}>
            {formatTemperature(receivedTemp)}
          </div>
        </div>
      )}
      {canOpenEditor && (
        <button
          className={styles['recipe-node-info__top-right-btn']}
          onClick={handleBtnClick}
          data-tutorial-node-editor-button={nodeId}
        >
          <Ellipsis size={14} />
        </button>
      )}
      <div className={titleClassName}>{displayName}</div>

      <div className={styles['recipe-node-info__stats']}>
        <div className={styles['recipe-node-info__col--left']}>
          <div className={styles['recipe-node-info__stat']}>
            <span className={styles['recipe-node-info__stat-label']}>Cycle: </span>
            <span className={styles['recipe-node-info__stat-value']}>
              {formatTime(displayCycleTime)}
            </span>
          </div>
          <div
            className={`${styles['recipe-node-info__stat']} ${styles['recipe-node-info__stat--power']}`}
          >
            <span className={styles['recipe-node-info__stat-label']}>Power: </span>
            <span className={styles['recipe-node-info__stat-value']}>
              {recipe ? formatRecipePowerLine(recipe, machineCount) : '0 MF/s'}
            </span>
          </div>
          <div className={styles['recipe-node-info__stat']}>
            <span className={styles['recipe-node-info__stat-label']}>Pollution: </span>
            <span className={styles['recipe-node-info__stat-value']}>
              {formatPollution((recipe?.pollution ?? 0) * pollutionMultiplier)}
            </span>
          </div>
        </div>

        <div className={styles['recipe-node-info__col--right']}>
          <div
            className={`${styles['recipe-node-info__machine-name']} ${styles[`tier-${machineTier}`]}`}
          >
            {machineName}
          </div>
          <div className={styles['recipe-node-info__machine-count']}>
            {machineCountConstraint && (
              <span
                className={styles['recipe-node-info__constraint-icon']}
                data-kind={machineCountConstraint.kind}
                title={constraintLabel}
                aria-label={constraintLabel}
              >
                {machineCountConstraint.kind === 'locked' ? (
                  <LockKeyhole aria-hidden="true" />
                ) : (
                  <Gauge aria-hidden="true" />
                )}
              </span>
            )}
            {formatMachineCount(machineCount)}
          </div>
        </div>
      </div>
    </div>
  );
}
