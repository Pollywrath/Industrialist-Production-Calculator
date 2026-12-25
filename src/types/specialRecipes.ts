import type { ProductType, Recipe } from './data';
import type { GameVersion } from '../data/gameVersions';
import type { ResearchInfrastructureStats } from '../utils/researchInfrastructure';

export type SettingType = 'number' | 'select' | 'product';

export interface BaseSettingDefinition {
  type: SettingType;
  label: string;
  visibleWhen?: (settings: Record<string, unknown>) => boolean;
  dynamicLabel?: (
    settings: Record<string, unknown>,
    globalSettings?: Record<string, unknown>,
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
    globalSettings?: Record<string, unknown>,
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
  temperatures: Record<number, number>;
  helpers: RecipeComputeHelpers;
}

export interface SpecialRecipeAutocompleteSizingContext {
  globalSettings?: Record<string, unknown>;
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
  globalSettings?: Record<string, unknown>;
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

export interface SpecialRecipeThermal {
  inlets: Record<number, string>;
  requirements?: Record<
    number,
    { min?: SpecialRecipeThermalBound; max?: SpecialRecipeThermalBound }
  >;
}

export type SpecialRecipeBase = Omit<
  Recipe,
  'version' | 'potential_inputs' | 'potential_outputs' | 'isSellTrash'
>;

export type SpecialRecipeOverrides = Partial<Omit<SpecialRecipeBase, 'id' | 'machine_id'>>;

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
  description?: string;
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
