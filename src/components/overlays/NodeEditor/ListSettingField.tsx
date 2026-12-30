import { Plus, Trash2 } from 'lucide-react';
import type { GameVersion } from '../../../data/gameVersions';
import { getAllProducts } from '../../../data/lookup';
import type { GlobalSettings } from '../../../types/globalSettings';
import type {
  ListItemSettingDefinition,
  ListSettingDefinition,
  ProductSettingDefinition,
  SelectSettingDefinition,
} from '../../../types/specialRecipes';
import type { ResearchInfrastructureStats } from '../../../utils/researchInfrastructure';
import { SearchDropdown } from '../../shared/SearchDropdown';
import { ValidatedNumberInput } from '../../shared/ValidatedNumberInput';
import styles from './NodeEditor.module.css';

interface ListSettingFieldProps {
  definition: ListSettingDefinition;
  value: unknown;
  onChange: (value: Record<string, unknown>[]) => void;
  globalSettings: GlobalSettings;
  temperatures: Record<number, number>;
  helpers: {
    resolveProduct: (side: 'input' | 'output', index: number) => string;
    hasConnection: (side: 'input' | 'output', index: number) => boolean;
  };
  researchInfrastructure: ResearchInfrastructureStats;
  gameVersion?: GameVersion;
  connectedValues?: Record<number, Record<string, unknown>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function getDefaultItem(definition: ListSettingDefinition): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(definition.itemFields).map(([key, field]) => [key, field.default]),
  );
}

function getProductOptions(definition: ProductSettingDefinition, gameVersion?: GameVersion) {
  const allowedProducts = definition.productIds ? new Set(definition.productIds) : undefined;
  const products = getAllProducts(gameVersion).filter(
    (product) =>
      product.type === (definition.productType ?? 'Fluid') &&
      (!allowedProducts || allowedProducts.has(product.id)),
  );
  return [
    ...(definition.allowNone ? [{ value: '', label: 'No product' }] : []),
    ...products.map((product) => ({ value: product.id, label: product.name })),
  ];
}

function getSelectOptions(
  definition: SelectSettingDefinition,
  item: Record<string, unknown>,
  globalSettings: GlobalSettings,
) {
  return definition.getOptions?.(item, globalSettings) ?? definition.options;
}

function ListItemInput({
  definition,
  value,
  item,
  onChange,
  globalSettings,
  temperatures,
  helpers,
  researchInfrastructure,
  gameVersion,
  disabled,
}: {
  definition: ListItemSettingDefinition;
  value: unknown;
  item: Record<string, unknown>;
  onChange: (value: unknown) => void;
  globalSettings: GlobalSettings;
  temperatures: Record<number, number>;
  helpers: ListSettingFieldProps['helpers'];
  researchInfrastructure: ResearchInfrastructureStats;
  gameVersion?: GameVersion;
  disabled: boolean;
}) {
  if (definition.type === 'number') {
    const configuredMaximum = definition.getMax?.(item, globalSettings, { temperatures, helpers });
    const maximum =
      configuredMaximum !== undefined && Number.isFinite(configuredMaximum)
        ? configuredMaximum
        : definition.max;
    return (
      <ValidatedNumberInput
        value={value as number}
        onChange={onChange}
        defaultValue={definition.default}
        allowDecimals={definition.step !== 1}
        allowNegatives={definition.min === undefined || definition.min < 0}
        min={definition.min}
        max={maximum}
        step={definition.step}
        className={styles['node-editor-input']}
        disabled={disabled}
      />
    );
  }

  if (definition.type === 'select') {
    const options = getSelectOptions(definition, item, globalSettings);
    const displayValue = options.some((option) => option.value === value)
      ? value
      : options.some((option) => option.value === definition.default)
        ? definition.default
        : (options[0]?.value ?? '');
    return (
      <select
        value={String(displayValue)}
        onChange={(event) => {
          const selectedOption = options.find(
            (option) => String(option.value) === event.target.value,
          );
          onChange(selectedOption?.value ?? event.target.value);
        }}
        className={styles['node-editor-input']}
        disabled={disabled}
      >
        {options.map((option) => (
          <option key={String(option.value)} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  const options = getProductOptions(definition, gameVersion);
  const productId = typeof value === 'string' ? value : definition.default;
  const displayValue = options.some((option) => option.value === productId)
    ? productId
    : definition.allowNone
      ? ''
      : definition.default;
  const label = definition.dynamicLabel
    ? definition.dynamicLabel(item, globalSettings, {
        researchInfrastructure,
        temperatures,
        helpers,
      })
    : definition.label;

  return (
    <SearchDropdown
      value={displayValue}
      options={options}
      onChange={onChange}
      placeholder={
        options.length === 0 ? `No ${definition.productType ?? 'Fluid'} products` : label
      }
      disabled={disabled || options.length === 0}
    />
  );
}

export function ListSettingField({
  definition,
  value,
  onChange,
  globalSettings,
  temperatures,
  helpers,
  researchInfrastructure,
  gameVersion,
  connectedValues,
}: ListSettingFieldProps) {
  const items = Array.isArray(value)
    ? value.map((item) => (isRecord(item) ? item : {}))
    : definition.default;
  const canAdd = definition.maxItems === undefined || items.length < definition.maxItems;
  const canRemove = items.length > (definition.minItems ?? 0);

  const updateItem = (index: number, key: string, nextValue: unknown) => {
    const nextItems = [...items];
    nextItems[index] = { ...nextItems[index], [key]: nextValue };
    onChange(nextItems);
  };

  return (
    <div className={styles['setting-list']}>
      {items.map((item, index) => (
        <div className={styles['setting-list-item']} key={index}>
          <div className={styles['setting-list-item-header']}>
            <span>
              {definition.itemLabel} {index + 1}
            </span>
            {canRemove && (
              <button
                type="button"
                className={styles['node-editor-btn-icon']}
                onClick={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))}
                title={`Remove ${definition.itemLabel} ${index + 1}`}
                aria-label={`Remove ${definition.itemLabel} ${index + 1}`}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
          <div
            className={`${styles['setting-list-item-fields']} ${
              definition.itemLayout === 'row' ? styles['setting-list-item-fields-row'] : ''
            }`}
          >
            {Object.entries(definition.itemFields).map(([key, fieldDefinition]) => {
              if (fieldDefinition.visibleWhen && !fieldDefinition.visibleWhen(item)) return null;
              const itemValue = item[key] ?? fieldDefinition.default;
              const connectedItemValue = connectedValues?.[index]?.[key];
              const isConnected = connectedItemValue !== undefined;
              const label = fieldDefinition.dynamicLabel
                ? fieldDefinition.dynamicLabel(item, globalSettings, {
                    researchInfrastructure,
                    temperatures,
                    helpers,
                  })
                : fieldDefinition.label;
              return (
                <div className={styles['setting-list-item-field']} key={key}>
                  <label>{label}</label>
                  <ListItemInput
                    definition={fieldDefinition}
                    value={isConnected ? connectedItemValue : itemValue}
                    item={item}
                    disabled={isConnected}
                    onChange={(nextValue) => updateItem(index, key, nextValue)}
                    globalSettings={globalSettings}
                    temperatures={temperatures}
                    helpers={helpers}
                    researchInfrastructure={researchInfrastructure}
                    gameVersion={gameVersion}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {canAdd && (
        <button
          type="button"
          className={styles['setting-list-add']}
          onClick={() => onChange([...items, getDefaultItem(definition)])}
        >
          <Plus size={14} /> Add {definition.itemLabel}
        </button>
      )}
    </div>
  );
}
