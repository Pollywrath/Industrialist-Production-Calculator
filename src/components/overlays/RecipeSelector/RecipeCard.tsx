import { useState } from 'react';
import type { HandleDataType, Recipe } from '../../../types/data';
import { getProductIconPath } from '../../../data/productIcons';
import {
  getMachineName,
  getProductName,
  getMachine,
  resolveActiveRecipe,
} from '../../../data/lookup';
import { getSpecialRecipe } from '../../../data/registry';
import {
  getRateMultiplier,
  getNormalizedCycleTime,
  calculateMachineCountFromRate,
} from '../../../utils/recipeComputation';
import {
  formatPollution,
  formatTime,
  formatQuantity,
  formatMachineCount,
} from '../../../utils/unitFormatting';
import { formatRecipePowerLine } from '../../../utils/recipePower';
import { Star } from 'lucide-react';
import styles from './RecipeSelector.module.css';
import { findBestProductMatch } from './productMatch';
import { isTutorialActive } from '../../../stores/useTutorialStore';
import { useGlobalSettingsStore } from '../../../stores/useGlobalSettingsStore';

interface RecipeCardProps {
  recipe: Recipe;
  rateMode: 'second' | 'minute' | 'hour' | 'raw';
  clickedRateInfo: { clickedPerSecondRate: number } | null;
  preselectedSourceSide: 'input' | 'output' | null;
  preselectedProductId: string | null;
  preselectedHandleType: HandleDataType | '' | null;
  onAddRecipe: (recipeId: string) => void;
  isFavorite: boolean;
  onToggleFavorite: (recipeId: string) => void;
}

function ProductIcon({
  productId,
  productName,
  version,
}: {
  productId: string;
  productName: string;
  version: import('../../../data/gameVersions').GameVersion;
}) {
  const [error, setError] = useState(false);
  const iconPath = getProductIconPath(productId, version);

  if (error || !iconPath) {
    return <>{productName.charAt(0).toUpperCase()}</>;
  }

  return (
    <img
      key={productId}
      src={iconPath}
      alt={productName}
      loading="lazy"
      decoding="async"
      className={styles['product-icon']}
      onError={() => setError(true)}
    />
  );
}

export function RecipeCard({
  recipe: initialRecipe,
  rateMode,
  clickedRateInfo,
  preselectedSourceSide,
  preselectedProductId,
  preselectedHandleType,
  onAddRecipe,
  isFavorite,
  onToggleFavorite,
}: RecipeCardProps) {
  const gameVersion = useGlobalSettingsStore((s) => s.settings.gameVersion);
  const specialRecipe = getSpecialRecipe(initialRecipe.id, gameVersion);
  const selectorConfiguration = specialRecipe?.configureRecipeSelector?.(
    preselectedProductId,
    clickedRateInfo?.clickedPerSecondRate ?? null,
  );
  const productSettings = preselectedProductId
    ? specialRecipe?.resolveSettings?.(preselectedProductId)
    : null;
  const recipeSettings = selectorConfiguration?.settings ?? productSettings;
  let recipe = initialRecipe;
  if (recipeSettings) {
    recipe =
      resolveActiveRecipe(initialRecipe.id, recipeSettings, undefined, undefined, {
        gameVersion,
      }) ?? initialRecipe;
  }

  const multiplier = getRateMultiplier(recipe.cycle_time, rateMode);
  const displayCycleTime = getNormalizedCycleTime(recipe.cycle_time, rateMode);
  const machineTier = getMachine(recipe.machine_id)?.tier || 1;
  let neededMachineCount = selectorConfiguration?.machineCount ?? 1;

  if (!selectorConfiguration && clickedRateInfo) {
    const { clickedPerSecondRate } = clickedRateInfo;
    const targetList = preselectedSourceSide === 'input' ? recipe.outputs : recipe.inputs;

    const targetEntry = findBestProductMatch(
      targetList,
      preselectedProductId,
      preselectedHandleType,
    );
    if (targetEntry) {
      const candidateBaseQty = targetEntry.quantity;
      if (candidateBaseQty > 0) {
        neededMachineCount = calculateMachineCountFromRate(
          clickedPerSecondRate,
          recipe.cycle_time,
          candidateBaseQty,
        );
      }
    }
  }

  const pollutionMultiplier =
    recipe.pollutionIndependentOfMachineCount || specialRecipe?.pollutionIndependentOfMachineCount
      ? 1
      : neededMachineCount;

  return (
    <div
      className={styles['recipe-selector-card']}
      onClick={() => onAddRecipe(recipe.id)}
      data-tutorial-recipe-card={recipe.id}
    >
      <div className={styles['recipe-card-top']}>
        <div className={styles['recipe-card-top-left']}>
          <button
            className={`${styles['recipe-card-fav-btn']}${isFavorite ? ` ${styles['is-favorite']}` : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              if (isTutorialActive()) return;
              onToggleFavorite(recipe.id);
            }}
          >
            <Star
              size={14}
              fill={isFavorite ? 'var(--theme-color-primary)' : 'none'}
              color={isFavorite ? 'var(--theme-color-primary)' : 'currentColor'}
            />
          </button>
          <span className={styles['recipe-card-machine-name']}>
            {formatMachineCount(neededMachineCount)}x{' '}
            <span className={styles[`tier-${machineTier}`]}>
              {getMachineName(recipe.machine_id)}
            </span>
          </span>
        </div>
        <div className={styles['recipe-card-top-right']}>
          <span
            className={`${styles['recipe-card-pollution']} ${recipe.pollution < 0 ? styles['success'] : ''}`.trim()}
          >
            {formatPollution(recipe.pollution * pollutionMultiplier)}
          </span>
        </div>
      </div>

      <div
        className={`${styles['recipe-card-bottom']}${recipe.inputs.length === 0 ? ` ${styles['has-no-inputs']}` : ''}${recipe.outputs.length === 0 ? ` ${styles['has-no-outputs']}` : ''}`}
      >
        {recipe.inputs.length > 0 && (
          <div className={`${styles['recipe-card-col']} ${styles['recipe-card-col-inputs']}`}>
            {recipe.inputs.map((inp, idx) => {
              const productName = getProductName(inp.product_id);
              const scale = inp.independentOfMachineCount ? 1 : neededMachineCount;
              return (
                <div key={`${inp.product_id}-${idx}`} className={styles['recipe-card-io-item']}>
                  <div className={styles['recipe-card-io-square-wrapper']}>
                    <div className={styles['recipe-card-io-square']}>
                      <ProductIcon
                        key={`${gameVersion}:${inp.product_id}`}
                        productId={inp.product_id}
                        productName={productName}
                        version={gameVersion}
                      />
                    </div>
                    <span className={styles['recipe-card-io-quantity']}>
                      {formatQuantity(inp.quantity * multiplier * scale)}
                    </span>
                  </div>
                  <span className={styles['recipe-card-io-name']}>{productName}</span>
                </div>
              );
            })}
          </div>
        )}

        <div className={`${styles['recipe-card-col']} ${styles['recipe-card-col-arrow']}`}>
          <div className={styles['recipe-card-arrow-container']}>
            <div className={`${styles['recipe-card-arrow-info']} ${styles['above']}`}>
              {formatTime(displayCycleTime)}
            </div>
            <div className={styles['recipe-card-arrow']}>
              <div className={styles['recipe-card-arrow-line']} />
              <div className={styles['recipe-card-arrow-head']} />
            </div>
            <div className={`${styles['recipe-card-arrow-info']} ${styles['below']}`}>
              {formatRecipePowerLine(recipe, neededMachineCount)}
            </div>
          </div>
        </div>

        {recipe.outputs.length > 0 && (
          <div className={`${styles['recipe-card-col']} ${styles['recipe-card-col-outputs']}`}>
            {recipe.outputs.map((out, idx) => {
              const productName = getProductName(out.product_id);
              const scale = out.independentOfMachineCount ? 1 : neededMachineCount;
              return (
                <div key={`${out.product_id}-${idx}`} className={styles['recipe-card-io-item']}>
                  <div className={styles['recipe-card-io-square-wrapper']}>
                    <div className={styles['recipe-card-io-square']}>
                      <ProductIcon
                        key={`${gameVersion}:${out.product_id}`}
                        productId={out.product_id}
                        productName={productName}
                        version={gameVersion}
                      />
                    </div>
                    <span className={styles['recipe-card-io-quantity']}>
                      {formatQuantity(out.quantity * multiplier * scale)}
                    </span>
                  </div>
                  <span className={styles['recipe-card-io-name']}>{productName}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
