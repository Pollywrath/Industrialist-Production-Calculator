import type { GameVersion } from '../data/gameVersions';
import type { GameDifficulty } from './globalSettings';

export type ProductType = 'Item' | 'Fluid';
export type HandleDataType = 'item' | 'fluid';
export type PowerType = 'MV' | 'HV';

export type MachinePortDirection = 'input' | 'output' | 'both';
export type MachinePortSide = 'top' | 'right' | 'bottom' | 'left';

export interface MachineSize {
  x: number;
  y: number;
}

export interface MachineAvailabilityRules {
  requiresOreNodesEnabled?: boolean;
  unavailableIn?: GameDifficulty[];
}

interface BaseMachinePort {
  id: string;
  direction: MachinePortDirection;
  x: number;
  y: number;
  width: number;
}

export interface ProductMachinePort extends BaseMachinePort {
  type: 'product';
  side: MachinePortSide;
  product_type: ProductType;
}

export interface PowerMachinePort extends BaseMachinePort {
  type: 'power';
  power_type: PowerType;
}

export type MachinePort = ProductMachinePort | PowerMachinePort;

export interface Machine {
  id: string;
  version?: GameVersion;
  name: string;
  cost: number;
  tier: number;
  size: MachineSize;
  variant: string;
  limited: boolean;
  research: string;
  category: string;
  subcategory: string;
  ports?: MachinePort[];
  sandboxOnly?: boolean;
  sandboxPlusOnly?: boolean;
  requiresManualOperation?: boolean;
  availability?: MachineAvailabilityRules;
}

export interface Product {
  id: string;
  version?: GameVersion;
  name: string;
  sell_price: number;
  rp_multiplier: number;
  type: ProductType;
  shc?: number;
  profit?: boolean;
  research?: boolean;
}

export interface RecipePowerEffect {
  power_type: PowerType;
  power_use: number;
  label?: string;
  accounting?: 'normal' | 'output_delta';
  powerIndependentOfMachineCount?: boolean;
}

export interface RecipeInput {
  product_id: string;
  quantity: number;
  allowZeroQuantity?: boolean;
  port_ids?: string[];
  handle_type?: HandleDataType;
  product_link_id?: string;
  variable?: boolean;
  independentOfMachineCount?: boolean;
  flowDependencies?: { sourceInputIndex: number; coefficient: number }[];
  pollutionPerFlow?: number;
}

export interface RecipeOutput {
  product_id: string;
  quantity: number;
  temperature: number;
  allowZeroQuantity?: boolean;
  port_ids?: string[];
  handle_type?: HandleDataType;
  product_link_id?: string;
  voidable?: boolean;
  variable?: boolean;
  independentOfMachineCount?: boolean;
}

export interface RecipeRuntimeState {
  boilerTemp?: number;
  hxTemp?: number;
  turbineTemp?: number;
}

export interface Recipe {
  id: string;
  version?: GameVersion;
  name: string;
  machine_id: string;
  cycle_time: number;
  power_use: number;
  power_type: PowerType;
  powerEffects?: RecipePowerEffect[];
  powerAccountingEffects?: RecipePowerEffect[];
  pollution: number;
  inputs: RecipeInput[];
  outputs: RecipeOutput[];
  runtime?: RecipeRuntimeState;
  isSellTrash?: boolean;
  potential_inputs?: string[];
  potential_outputs?: string[];
  powerIndependentOfMachineCount?: boolean;
  pollutionIndependentOfMachineCount?: boolean;
}

export interface Research {
  id: string;
  version?: GameVersion;
  name: string;
  rp_cost: number;
  category: string;
  prerequisites: string[];
}
