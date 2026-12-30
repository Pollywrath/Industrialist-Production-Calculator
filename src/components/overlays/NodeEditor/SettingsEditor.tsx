import type { Recipe } from '../../../types/data';
import type { GameVersion } from '../../../data/gameVersions';
import type {
  ProductSettingDefinition,
  SelectSettingDefinition,
  SettingDefinition,
} from '../../../types/specialRecipes';
import {
  getThermalInletManualTemperature,
  getThermalInletSettingKey,
} from '../../../types/specialRecipes';
import { getSpecialRecipe } from '../../../data/registry';
import { useNodeEditorStore } from './NodeEditorContext';
import { useFlowResultStore } from '../../../stores/useFlowResultStore';
import { useGlobalSettingsStore } from '../../../stores/useGlobalSettingsStore';
import { useFlowStore } from '../../../stores/useFlowStore';
import { useDashboardStore } from '../../../stores/useDashboardStore';
import type { ResearchInfrastructureStats } from '../../../utils/researchInfrastructure';
import type { GlobalSettings } from '../../../types/globalSettings';
import { ValidatedNumberInput } from '../../shared/ValidatedNumberInput';
import { SearchDropdown } from '../../shared/SearchDropdown';
import { ListSettingField } from './ListSettingField';
import { buildHandleId } from '../../../utils/idGenerator';
import { getAllProducts } from '../../../data/lookup';
import styles from './NodeEditor.module.css';

interface SettingsEditorProps {
  recipe: Recipe;
  nodeId: string;
  gameVersion?: GameVersion;
}

interface SettingItemProps {
  nodeId: string;
  settingKey: string;
  def: SettingDefinition;
  inputIndex: number | undefined;
  isConnected: boolean;
  value: unknown;
  connectedListValues?: Record<number, Record<string, unknown>>;
  updateSetting: (key: string, val: unknown) => void;
  resolvedSettings: Record<string, unknown>;
  globalSettings: GlobalSettings;
  temperatures: Record<number, number>;
  helpers: {
    resolveProduct: (side: 'input' | 'output', index: number) => string;
    hasConnection: (side: 'input' | 'output', index: number) => boolean;
  };
  researchInfrastructure: ResearchInfrastructureStats;
  gameVersion?: GameVersion;
}

function getProductOptions(def: ProductSettingDefinition, gameVersion?: GameVersion) {
  const productType = def.productType ?? 'Fluid';
  const allowedProducts = def.productIds ? new Set(def.productIds) : undefined;
  return getAllProducts(gameVersion).filter(
    (product) =>
      product.type === productType && (!allowedProducts || allowedProducts.has(product.id)),
  );
}

function getSelectOptions(
  def: SelectSettingDefinition,
  settings: Record<string, unknown>,
  globalSettings: GlobalSettings,
) {
  return def.getOptions?.(settings, globalSettings) ?? def.options;
}

function SettingItem({
  nodeId,
  settingKey,
  def,
  inputIndex,
  isConnected,
  value,
  connectedListValues,
  updateSetting,
  resolvedSettings,
  globalSettings,
  temperatures,
  helpers,
  researchInfrastructure,
  gameVersion,
}: SettingItemProps) {
  const propagatedTemp = useFlowResultStore((s) => s.inputTemps[nodeId]?.[inputIndex ?? -1]);
  const displayValue = isConnected && propagatedTemp !== undefined ? propagatedTemp : value;

  const labelText = def.dynamicLabel
    ? def.dynamicLabel(resolvedSettings, globalSettings, {
        researchInfrastructure,
        temperatures,
        helpers,
      })
    : def.label;
  const maxValue =
    def.type === 'number'
      ? (def.getMax?.(resolvedSettings, globalSettings, { temperatures, helpers }) ?? def.max)
      : undefined;
  const productOptions = def.type === 'product' ? getProductOptions(def, gameVersion) : [];
  const productDropdownOptions = [
    ...(def.type === 'product' && def.allowNone ? [{ value: '', label: 'No product' }] : []),
    ...productOptions.map((product) => ({ value: product.id, label: product.name })),
  ];
  const selectOptions =
    def.type === 'select' ? getSelectOptions(def, resolvedSettings, globalSettings) : [];
  const selectDisplayValue =
    def.type === 'select' && selectOptions.some((opt) => opt.value === displayValue)
      ? displayValue
      : def.type === 'select'
        ? selectOptions.some((opt) => opt.value === def.default)
          ? def.default
          : (selectOptions[0]?.value ?? '')
        : '';
  const productDisplayValue =
    def.type === 'product' && def.allowNone && displayValue === ''
      ? ''
      : def.type === 'product' && productOptions.some((p) => p.id === displayValue)
        ? (displayValue as string)
        : def.type === 'product'
          ? productOptions.some((p) => p.id === def.default)
            ? def.default
            : ''
          : '';

  return (
    <div
      className={styles['node-editor-group']}
      data-tutorial-node-editor={`setting-${settingKey}`}
    >
      <label>{labelText}</label>
      {def.type === 'number' && (
        <ValidatedNumberInput
          value={displayValue as number}
          onChange={(val) => updateSetting(settingKey, val)}
          defaultValue={def.default as number}
          allowDecimals={def.step !== 1}
          allowNegatives={true}
          min={def.min}
          max={maxValue}
          step={def.step}
          className={styles['node-editor-input']}
          disabled={isConnected}
        />
      )}
      {def.type === 'select' && (
        <select
          value={String(selectDisplayValue)}
          onChange={(e) => {
            const selectedOption = selectOptions.find(
              (opt) => String(opt.value) === e.target.value,
            );
            updateSetting(settingKey, selectedOption?.value ?? e.target.value);
          }}
          className={styles['node-editor-input']}
          disabled={isConnected}
        >
          {selectOptions.map((opt) => (
            <option key={String(opt.value)} value={opt.value as string | number}>
              {opt.label}
            </option>
          ))}
        </select>
      )}
      {def.type === 'product' && (
        <SearchDropdown
          value={productDisplayValue}
          options={productDropdownOptions}
          onChange={(selectedProductId) => updateSetting(settingKey, selectedProductId)}
          placeholder={
            productDropdownOptions.length === 0
              ? `No ${def.productType ?? 'Fluid'} products`
              : 'Search & select product...'
          }
          disabled={isConnected || productDropdownOptions.length === 0}
        />
      )}
      {def.type === 'list' && (
        <ListSettingField
          definition={def}
          value={value}
          onChange={(nextValue) => updateSetting(settingKey, nextValue)}
          globalSettings={globalSettings}
          temperatures={temperatures}
          helpers={helpers}
          researchInfrastructure={researchInfrastructure}
          gameVersion={gameVersion}
          connectedValues={connectedListValues}
        />
      )}
    </div>
  );
}

export function SettingsEditor({ recipe, nodeId, gameVersion }: SettingsEditorProps) {
  const sr = getSpecialRecipe(recipe.id, gameVersion);
  const settings = useNodeEditorStore((s) => s.settings);
  const updateSetting = useNodeEditorStore((s) => s.updateSetting);
  const globalSettings = useGlobalSettingsStore((s) => s.settings);
  const edges = useFlowStore((s) => s.edges);
  const inputTempsMap = useFlowResultStore((s) => s.inputTemps[nodeId]);
  const resolvedProducts = useFlowResultStore((s) => s.resolvedProducts);
  const researchInfrastructure = useDashboardStore((s) => s.researchInfrastructure);

  if (!sr) {
    return (
      <div className={styles['node-editor-empty']}>No settings available for this recipe.</div>
    );
  }

  const inputToSettingKey = sr.thermal?.inlets ?? {};
  const settingKeyToInputIndices: Record<string, number[]> = {};
  for (const [inpIdxStr, inlet] of Object.entries(inputToSettingKey)) {
    const settingK = getThermalInletSettingKey(inlet);
    (settingKeyToInputIndices[settingK] ??= []).push(Number(inpIdxStr));
  }

  const resolvedSettings = settings;
  const visibilitySettings = {
    ...settings,
    ...Object.fromEntries(
      Object.entries(sr.settings).map(([key, def]) => [key, settings[key] ?? def.default]),
    ),
  };
  const helpers = {
    globalSettings,
    resolveProduct: (side: 'input' | 'output', index: number) =>
      resolvedProducts[buildHandleId(nodeId, side, index)] ?? '',
    hasConnection: (side: 'input' | 'output', index: number) => {
      const handleId = buildHandleId(nodeId, side, index);
      return edges.some(
        (edge) =>
          !edge.id.startsWith('proxy-') &&
          (side === 'input' ? edge.targetHandle : edge.sourceHandle) === handleId,
      );
    },
  };
  const temperatures: Record<number, number> = {};
  for (const [inputIndexText, inlet] of Object.entries(inputToSettingKey)) {
    const inputIndex = Number(inputIndexText);
    const isConnected = helpers.hasConnection('input', inputIndex);
    const connectedTemperature = isConnected ? inputTempsMap?.[inputIndex] : undefined;
    const manualTemperature = getThermalInletManualTemperature(
      inlet,
      inputIndex,
      settings,
      sr.settings,
    );
    const temperature = connectedTemperature ?? manualTemperature;
    if (typeof temperature === 'number' && Number.isFinite(temperature)) {
      temperatures[inputIndex] = temperature;
    }
  }

  return (
    <div className={styles['settings-editor']}>
      {sr.description && (
        <div className={styles['node-editor-description']}>
          {typeof sr.description === 'string' ? (
            sr.description
          ) : (
            <>
              {sr.description.before}
              <a href={sr.description.href} target="_blank" rel="noopener noreferrer">
                {sr.description.linkText}
              </a>
              {sr.description.after}
            </>
          )}
        </div>
      )}
      {Object.entries(sr.settings).map(([key, def]) => {
        if (def.visibleWhen && !def.visibleWhen(visibilitySettings)) return null;
        const value = settings[key] ?? def.default;
        const inputIndices = settingKeyToInputIndices[key] ?? [];
        const inputIndex = inputIndices.length === 1 ? inputIndices[0] : undefined;
        const isConnected =
          inputIndices.length > 0 &&
          inputIndices.every((index) => {
            const inputHandleId = buildHandleId(nodeId, 'input', index);
            return edges.some(
              (edge) => !edge.id.startsWith('proxy-') && edge.targetHandle === inputHandleId,
            );
          });
        const connectedListValues = Object.fromEntries(
          Object.entries(inputToSettingKey).flatMap(([inputIndexText, inlet]) => {
            if (typeof inlet === 'string' || inlet.settingKey !== key) return [];
            const inputIndex = Number(inputIndexText);
            const connectedTemperature = helpers.hasConnection('input', inputIndex)
              ? inputTempsMap?.[inputIndex]
              : undefined;
            return typeof connectedTemperature === 'number'
              ? [[inputIndex, { [inlet.itemFieldKey]: connectedTemperature }]]
              : [];
          }),
        );

        return (
          <SettingItem
            key={key}
            nodeId={nodeId}
            settingKey={key}
            def={def}
            inputIndex={inputIndex}
            isConnected={isConnected}
            value={value}
            connectedListValues={connectedListValues}
            updateSetting={updateSetting}
            resolvedSettings={resolvedSettings}
            globalSettings={globalSettings}
            temperatures={temperatures}
            helpers={helpers}
            researchInfrastructure={researchInfrastructure}
            gameVersion={gameVersion}
          />
        );
      })}
    </div>
  );
}
