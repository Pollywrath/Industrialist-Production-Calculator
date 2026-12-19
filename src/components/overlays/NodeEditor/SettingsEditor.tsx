import type { Recipe } from '../../../types/data';
import type { GameVersion } from '../../../data/gameVersions';
import type {
  ProductSettingDefinition,
  SelectSettingDefinition,
  SettingDefinition,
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
  updateSetting: (key: string, val: unknown) => void;
  resolvedSettings: Record<string, unknown>;
  globalSettings: GlobalSettings;
  researchInfrastructure: ResearchInfrastructureStats;
  gameVersion?: GameVersion;
}

function getProductOptions(def: ProductSettingDefinition, gameVersion?: GameVersion) {
  const productType = def.productType ?? 'Fluid';
  return getAllProducts(gameVersion).filter((p) => p.type === productType);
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
  updateSetting,
  resolvedSettings,
  globalSettings,
  researchInfrastructure,
  gameVersion,
}: SettingItemProps) {
  const propagatedTemp = useFlowResultStore((s) => s.inputTemps[nodeId]?.[inputIndex ?? -1]);
  const displayValue = isConnected && propagatedTemp !== undefined ? propagatedTemp : value;

  const labelText = def.dynamicLabel
    ? def.dynamicLabel(resolvedSettings, globalSettings, { researchInfrastructure })
    : def.label;
  const maxValue =
    def.type === 'number' ? (def.getMax?.(resolvedSettings, globalSettings) ?? def.max) : undefined;
  const productOptions = def.type === 'product' ? getProductOptions(def, gameVersion) : [];
  const productDropdownOptions = productOptions.map((product) => ({
    value: product.id,
    label: product.name,
  }));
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
    def.type === 'product' && productOptions.some((p) => p.id === displayValue)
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
  const researchInfrastructure = useDashboardStore((s) => s.researchInfrastructure);

  if (!sr) {
    return (
      <div className={styles['node-editor-empty']}>No settings available for this recipe.</div>
    );
  }

  const inputToSettingKey = sr.inputTemperatureSettings ?? {};
  const settingKeyToInputIndex: Record<string, number> = {};
  for (const [inpIdxStr, settingK] of Object.entries(inputToSettingKey)) {
    settingKeyToInputIndex[settingK] = Number(inpIdxStr);
  }

  const resolvedSettings = { ...settings };
  if (sr.inputTemperatureSettings && inputTempsMap) {
    for (const [inpIdxStr, settingK] of Object.entries(sr.inputTemperatureSettings)) {
      const inpIdx = Number(inpIdxStr);
      const handleId = buildHandleId(nodeId, 'input', inpIdx);
      const isConnected = edges.some(
        (edge) => !edge.id.startsWith('proxy-') && edge.targetHandle === handleId,
      );
      const tempVal = inputTempsMap[inpIdx];
      if (isConnected && tempVal !== undefined) {
        resolvedSettings[settingK] = tempVal;
      }
    }
  }

  return (
    <div className={styles['settings-editor']}>
      {sr.description && <div className={styles['node-editor-description']}>{sr.description}</div>}
      {Object.entries(sr.settings).map(([key, def]) => {
        const value = settings[key] ?? def.default;
        const inputIndex = settingKeyToInputIndex[key];
        const inputHandleId =
          inputIndex !== undefined ? buildHandleId(nodeId, 'input', inputIndex) : null;
        const isConnected =
          inputHandleId !== null &&
          edges.some(
            (edge) => !edge.id.startsWith('proxy-') && edge.targetHandle === inputHandleId,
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
            updateSetting={updateSetting}
            resolvedSettings={resolvedSettings}
            globalSettings={globalSettings}
            researchInfrastructure={researchInfrastructure}
            gameVersion={gameVersion}
          />
        );
      })}
    </div>
  );
}
