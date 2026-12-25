import type { Recipe } from '../types/data';
import type { LinkedFlowStreamDefinition, SpecialRecipe } from '../types/specialRecipes';
import { ceilMachineCount } from './precision';

export interface MachineFlowDistribution {
  machineCount: number;
  flowRatePerMachine: number;
}

export function distributeFlowAcrossMachines(
  totalFlowRate: number,
  maximumFlowPerMachine: number,
): MachineFlowDistribution {
  const maximumFlow = Number.isFinite(maximumFlowPerMachine)
    ? Math.max(0, maximumFlowPerMachine)
    : 0;
  const totalFlow = Number.isFinite(totalFlowRate) ? Math.max(0, totalFlowRate) : 0;

  if (maximumFlow === 0 || totalFlow === 0) {
    return { machineCount: 1, flowRatePerMachine: 0 };
  }

  const machineCount = Math.max(1, ceilMachineCount(totalFlow / maximumFlow));
  return {
    machineCount,
    flowRatePerMachine: totalFlow / machineCount,
  };
}

export function getLinkedFlowStreamForPort(
  recipe: Recipe,
  specialRecipe: SpecialRecipe | undefined,
  side: 'input' | 'output',
  index: number,
): LinkedFlowStreamDefinition | undefined {
  return specialRecipe?.linkedFlowStreams?.find((stream) => {
    const input = recipe.inputs[stream.inputIndex];
    const output = recipe.outputs[stream.outputIndex];
    return (
      (side === 'input' ? stream.inputIndex : stream.outputIndex) === index &&
      input?.product_link_id?.trim() === stream.id &&
      output?.product_link_id?.trim() === stream.id
    );
  });
}
