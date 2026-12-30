import type { ProductType, Recipe } from './data';
import type { GameVersion } from '../data/gameVersions';
import type { GlobalSettings } from './globalSettings';
import type { ResearchInfrastructureStats } from '../utils/researchInfrastructure';

export type SettingType = 'number' | 'select' | 'product' | 'list';

export interface BaseSettingDefinition {
  type: SettingType;
  label: string;
  visibleWhen?: (settings: Record<string, unknown>) => boolean;
  dynamicLabel?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
    context?: {
      researchInfrastructure: ResearchInfrastructureStats;
      temperatures: Record<number, number>;
      helpers: RecipeComputeHelpers;
    },
  ) => string;
}

export interface NumberSettingDefinition extends BaseSettingDefinition {
  type: 'number';
  default: number;
  min?: number;
  max?: number;
  getMax?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
    context?: { temperatures: Record<number, number>; helpers: RecipeComputeHelpers },
  ) => number;
  step?: number;
}

export interface SelectSettingDefinition extends BaseSettingDefinition {
  type: 'select';
  default: unknown;
  options: { label: string; value: unknown }[];
  getOptions?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
  ) => { label: string; value: unknown }[];
}

export interface ProductSettingDefinition extends BaseSettingDefinition {
  type: 'product';
  default: string;
  productType?: ProductType;
  productIds?: readonly string[];
  allowNone?: boolean;
}

export type ListItemSettingDefinition =
  | NumberSettingDefinition
  | SelectSettingDefinition
  | ProductSettingDefinition;

export interface ListSettingDefinition extends BaseSettingDefinition {
  type: 'list';
  default: Record<string, unknown>[];
  itemLabel: string;
  itemFields: Record<string, ListItemSettingDefinition>;
  itemLayout?: 'row';
  maxItems?: number;
  minItems?: number;
}

export type SettingDefinition =
  | NumberSettingDefinition
  | SelectSettingDefinition
  | ProductSettingDefinition
  | ListSettingDefinition;

export interface SpecialRecipeAutocompleteContext {
  globalSettings?: GlobalSettings;
  temperatures: Record<number, number>;
  helpers: RecipeComputeHelpers;
}

export interface SpecialRecipeAutocompleteSizingContext {
  globalSettings?: GlobalSettings;
  temperatures: Record<number, number>;
  helpers: RecipeComputeHelpers;
  requiredOutputRates: number[];
  machineCount: number;
}

export interface SpecialRecipeAutocompleteSizingResult {
  settings: Record<string, unknown>;
  machineCount: number;
}

export interface RecipeSelectorConfiguration {
  settings: Record<string, unknown>;
  machineCount: number;
}

export interface LinkedFlowStreamDefinition {
  id: string;
  inputIndex: number;
  outputIndex: number;
  getMaximumFlowPerMachine: (productId: string) => number;
}

export interface RecipeComputeHelpers {
  globalSettings?: GlobalSettings;
  resolveProduct: (side: 'input' | 'output', index: number) => string;
  hasConnection: (side: 'input' | 'output', index: number) => boolean;
  getFlowRate?: (side: 'input' | 'output', index: number) => number;
  getConnectedRate?: (side: 'input' | 'output', index: number) => number;
  getConnectionOrder?: (side: 'input' | 'output', index: number) => number | undefined;
  flowRatesResolved?: boolean;
  machineCount?: number;
}

export interface AutocompleteTemperatureRange {
  min?: number;
  max?: number;
}

export interface SpecialRecipeComputeContext {
  settings: Record<string, unknown>;
  temperatures: Record<number, number>;
  helpers: RecipeComputeHelpers;
}

export interface SpecialRecipeThermalRequirementContext extends SpecialRecipeComputeContext {
  inputIndex: number;
  productId: string;
}

export type SpecialRecipeThermalBound =
  | number
  | ((context: SpecialRecipeThermalRequirementContext) => number | undefined);

export interface SpecialRecipeThermalListInlet {
  settingKey: string;
  itemFieldKey: string;
}

export type SpecialRecipeThermalInletSetting = string | SpecialRecipeThermalListInlet;

export interface SpecialRecipeThermal {
  inlets: Record<number, SpecialRecipeThermalInletSetting>;
  requirements?: Record<
    number,
    { min?: SpecialRecipeThermalBound; max?: SpecialRecipeThermalBound }
  >;
}

export function getThermalInletSettingKey(inlet: SpecialRecipeThermalInletSetting): string {
  return typeof inlet === 'string' ? inlet : inlet.settingKey;
}

export function getThermalInletSettingDefinition(
  inlet: SpecialRecipeThermalInletSetting,
  definitions: Record<string, SettingDefinition>,
): NumberSettingDefinition | ListItemSettingDefinition | undefined {
  if (typeof inlet === 'string') {
    const definition = definitions[inlet];
    return definition?.type === 'number' ? definition : undefined;
  }
  const definition = definitions[inlet.settingKey];
  return definition?.type === 'list' && definition.itemFields[inlet.itemFieldKey]?.type === 'number'
    ? (definition.itemFields[inlet.itemFieldKey] as NumberSettingDefinition)
    : undefined;
}

export function getThermalInletManualTemperature(
  inlet: SpecialRecipeThermalInletSetting,
  inputIndex: number,
  settings: Record<string, unknown>,
  definitions: Record<string, SettingDefinition>,
): number | undefined {
  if (typeof inlet === 'string') {
    const definition = definitions[inlet];
    const value = settings[inlet] ?? definition?.default;
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  }

  const definition = definitions[inlet.settingKey];
  if (definition?.type !== 'list') return undefined;
  const rawItems = settings[inlet.settingKey] ?? definition.default;
  const item = Array.isArray(rawItems) ? rawItems[inputIndex] : undefined;
  const fieldDefinition = definition.itemFields[inlet.itemFieldKey];
  if (fieldDefinition?.type !== 'number') return undefined;
  const itemSettings =
    item !== null && typeof item === 'object' && !Array.isArray(item)
      ? (item as Record<string, unknown>)
      : undefined;
  const value = itemSettings?.[inlet.itemFieldKey] ?? fieldDefinition.default;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export type SpecialRecipeBase = Omit<
  Recipe,
  'version' | 'potential_inputs' | 'potential_outputs' | 'isSellTrash'
>;

export type SpecialRecipeOverrides = Partial<Omit<SpecialRecipeBase, 'id' | 'machine_id'>>;

export interface SpecialRecipeLinkedDescription {
  before?: string;
  linkText: string;
  href: string;
  after?: string;
}

export type SpecialRecipeDescription = string | SpecialRecipeLinkedDescription;

export interface SpecialRecipe {
  base: SpecialRecipeBase;
  version?: GameVersion;
  compatibilityAliases?: {
    id: string;
    name: string;
    defaultSettings: Record<string, unknown>;
  }[];
  isSellTrash?: boolean;
  autocompleteDisposalPriority?: 'primary' | 'secondary' | 'last-resort';
  description?: SpecialRecipeDescription;
  settings: Record<string, SettingDefinition>;
  thermal?: SpecialRecipeThermal;
  potentialInputs?: string[];
  potentialOutputs?: string[];
  potentialInputProductTypes?: ProductType[];
  potentialOutputProductTypes?: ProductType[];
  excludeFromAutocomplete?: boolean;
  autocompleteOnlyForTemperatureRequirements?: boolean;
  flowDependentInputs?: boolean;
  linkedFlowStreams?: LinkedFlowStreamDefinition[];
  pollutionIndependentOfMachineCount?: boolean;
  getAutocompleteSettings?: (
    defaults: Record<string, unknown>,
    context: SpecialRecipeAutocompleteContext,
  ) => Record<string, unknown>[];
  resolveAutocompleteSettings?: (
    settings: Record<string, unknown>,
    context: SpecialRecipeAutocompleteContext,
  ) => Record<string, unknown>;
  sizeAutocompleteSettings?: (
    settings: Record<string, unknown>,
    context: SpecialRecipeAutocompleteSizingContext,
  ) => Record<string, unknown> | SpecialRecipeAutocompleteSizingResult;
  autocompleteOutputTemperatureDependsOnInputs?: boolean;
  getAutocompleteInputTemperatureRange?: (
    settings: Record<string, unknown>,
    inputIndex: number,
    productId: string,
    context: SpecialRecipeAutocompleteContext,
  ) => AutocompleteTemperatureRange | null;
  getAutocompleteLinkedInputProducts?: (
    settings: Record<string, unknown>,
    inputIndex: number,
    context: SpecialRecipeAutocompleteContext,
  ) => string[] | null;
  allowAutocompleteLinkedOutputRecirculation?: boolean;
  preventAutocompleteRecipeChaining?: boolean;
  resolveSettings?: (productId: string) => Record<string, unknown> | null;
  configureRecipeSelector?: (
    productId: string | null,
    requestedRate: number | null,
  ) => RecipeSelectorConfiguration;
  compute?: (
    context: SpecialRecipeComputeContext,
    base: Readonly<SpecialRecipeBase>,
  ) => SpecialRecipeOverrides;
  computeMachineCost?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
    nodeId?: string,
  ) => number;
  computeMachineCostIndependentOfMachineCount?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
    nodeId?: string,
  ) => number;
  computeModelCount?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
    nodeId?: string,
  ) => number;
  computeModelCountIndependentOfMachineCount?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
    nodeId?: string,
  ) => number;
  computeMachineSpace?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
    nodeId?: string,
  ) => number;
  computeMachineSpaceIndependentOfMachineCount?: (
    settings: Record<string, unknown>,
    globalSettings?: GlobalSettings,
    nodeId?: string,
  ) => number;
}
