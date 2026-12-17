import type { ProductType, Recipe } from './data';
import type { GameVersion } from '../data/gameVersions';
import type { ResearchInfrastructureStats } from '../utils/researchInfrastructure';

export type SettingType = 'number' | 'select' | 'product';

export interface BaseSettingDefinition {
  type: SettingType;
  label: string;
  dynamicLabel?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
    context?: { researchInfrastructure: ResearchInfrastructureStats },
  ) => string;
}

export interface NumberSettingDefinition extends BaseSettingDefinition {
  type: 'number';
  default: number;
  min?: number;
  max?: number;
  getMax?: (settings: Record<string, unknown>, globalSettings?: Record<string, unknown>) => number;
  step?: number;
}

export interface SelectSettingDefinition extends BaseSettingDefinition {
  type: 'select';
  default: unknown;
  options: { label: string; value: unknown }[];
  getOptions?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
  ) => { label: string; value: unknown }[];
}

export interface ProductSettingDefinition extends BaseSettingDefinition {
  type: 'product';
  default: string;
  productType?: ProductType;
}

export type SettingDefinition =
  | NumberSettingDefinition
  | SelectSettingDefinition
  | ProductSettingDefinition;

export interface SpecialRecipeAutocompleteContext {
  globalSettings?: Record<string, unknown>;
}

export interface SpecialRecipeAutocompleteSizingContext {
  globalSettings?: Record<string, unknown>;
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

export interface SpecialRecipe {
  id: string;
  version?: GameVersion;
  name: string;
  machine_id: string;
  compatibilityAliases?: {
    id: string;
    name: string;
    defaultSettings: Record<string, unknown>;
  }[];
  isSellTrash?: boolean;
  autocompleteDisposalPriority?: 'primary' | 'secondary' | 'last-resort';
  description?: string;
  settings: Record<string, SettingDefinition>;
  inputTemperatureSettings?: Record<number, string>;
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
  ) => AutocompleteTemperatureRange | null;
  getAutocompleteLinkedInputProducts?: (
    settings: Record<string, unknown>,
    inputIndex: number,
  ) => string[] | null;
  allowAutocompleteLinkedOutputRecirculation?: boolean;
  preventAutocompleteRecipeChaining?: boolean;
  resolveSettings?: (productId: string) => Record<string, unknown> | null;
  configureRecipeSelector?: (
    productId: string | null,
    requestedRate: number | null,
  ) => RecipeSelectorConfiguration;
  compute: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
    nodeId?: string,
    helpers?: RecipeComputeHelpers,
  ) => Recipe;
  computeMachineCost?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
    nodeId?: string,
  ) => number;
  computeMachineCostIndependentOfMachineCount?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
    nodeId?: string,
  ) => number;
  computeModelCount?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
    nodeId?: string,
  ) => number;
  computeModelCountIndependentOfMachineCount?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
    nodeId?: string,
  ) => number;
  computeMachineSpace?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
    nodeId?: string,
  ) => number;
  computeMachineSpaceIndependentOfMachineCount?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
    nodeId?: string,
  ) => number;
}
