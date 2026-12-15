import type { Recipe } from '../../../../types/data';
import type { SpecialRecipe } from '../../../../types/specialRecipes';

export const m_van_depot_01: SpecialRecipe = {
  id: 'r_van_depot_01',
  name: 'Sell Item',
  machine_id: 'm_van_depot',
  isSellTrash: true,
  autocompleteDisposalPriority: 'last-resort',
  settings: {},
  compute: (_settings, _globalSettings, _nodeId, helpers) => {
    const resolvedItem = helpers?.hasConnection('input', 0)
      ? helpers.resolveProduct('input', 0) || 'any_item'
      : 'any_item';

    const recipe: Recipe = {
      id: 'r_van_depot_01',
      name: 'Sell Item',
      machine_id: 'm_van_depot',
      cycle_time: 80,
      power_use: 0,
      power_type: 'MV',
      pollution: 0.027,
      inputs: [{ product_id: resolvedItem, quantity: 85, port_ids: ['m_van_depot_port_1'] }],
      outputs: [],
    };

    return recipe;
  },
};
