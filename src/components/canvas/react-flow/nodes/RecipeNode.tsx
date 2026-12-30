import React, { useEffect, Suspense } from 'react';
import { useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import type { RecipeNodeType } from '../../../../types/nodes';
import { getMachineName, getMachine, resolveActiveRecipe } from '../../../../data/lookup';
import { RecipeNodeInfo } from './RecipeNodeInfo';
import { RecipeNodeIO } from './RecipeNodeIO';
import styles from './RecipeNode.module.css';
import { useUIStore } from '../../../../stores/useUIStore';
import { useFlowStore } from '../../../../stores/useFlowStore';
import { useGlobalSettingsStore } from '../../../../stores/useGlobalSettingsStore';
import { LoadingScreen } from '../../../shared/LoadingScreen';
import { overlayPrefetchCache, type NodeEditorProps } from '../../overlayPrefetchCache';

const FallbackNodeEditor: React.ComponentType<NodeEditorProps> = () => null;

const LazyNodeEditor = React.lazy(
  () =>
    import('../../../overlays/NodeEditor')
      .then((m) => {
        overlayPrefetchCache.NodeEditor = m.NodeEditor;
        return { default: m.NodeEditor };
      })
      .catch((err) => {
        console.warn('NodeEditor chunk load failed. Auto-refreshing application assets...', err);
        window.location.reload();
        return { default: FallbackNodeEditor };
      }) as Promise<{ default: React.ComponentType<NodeEditorProps> }>,
);

import {
  RECT_HEIGHT,
  RECT_GAP,
  BASE_INFO_HEIGHT,
  BOTTOM_PADDING,
  IO_COLUMN_PADDING,
} from '../../../../constants/layoutConstants';

import { useDataStore } from '../../../../stores/useDataStore';
import { useFlowResultStore } from '../../../../stores/useFlowResultStore';
import { getSpecialRecipe } from '../../../../data/registry';
import {
  requiresManualRecipeNodeVersionUpdate,
  updateRecipeNodeToVersion,
} from '../../../../utils/recipeNodeVersion';
import { needsRecipeNodeWarningBackground } from '../../../../utils/recipeNodeWarning';
import { machineIdFromRecipeId } from '../../../../utils/idGenerator';

export function RecipeNode({ id, data, height }: NodeProps<RecipeNodeType>) {
  const isEditorOpen = useUIStore((s) => s.nodeEditorOpenId === id);
  const setIsEditorOpen = (open: boolean) => {
    useUIStore.getState().setNodeEditorOpenId(open ? id : null);
  };
  const updateNodeInternals = useUpdateNodeInternals();
  const NodeEditor = overlayPrefetchCache.NodeEditor;

  const dbVersion = useDataStore((s) => s.dbVersion);
  const globalSettings = useGlobalSettingsStore((s) => s.settings);
  const currentGameVersion = globalSettings.gameVersion;
  const needsManualVersionUpdate = requiresManualRecipeNodeVersionUpdate(
    { id, data },
    currentGameVersion,
  );
  const needsWarningBackground = needsRecipeNodeWarningBackground({ id, data }, globalSettings);

  const committedRecipe = useFlowResultStore((s) => s.nodeRecipes[id]);
  const liveRecipe =
    dbVersion !== -1
      ? resolveActiveRecipe(data.recipeId, data.settings, id, undefined, {
          gameVersion: data.gameVersion,
        })
      : undefined;
  const flowResultGraphVersion = useFlowResultStore((s) => s.graphVersion);
  const flowResultDataDbVersion = useFlowResultStore((s) => s.dataDbVersion);
  const currentGraphVersion = useFlowStore((s) => s.graphVersion);
  const hasFreshSolveSnapshot =
    flowResultGraphVersion === currentGraphVersion && flowResultDataDbVersion === dbVersion;
  const recipe = !liveRecipe
    ? undefined
    : hasFreshSolveSnapshot
      ? (committedRecipe ?? liveRecipe)
      : liveRecipe;

  const inputTempsMap = useFlowResultStore((s) => s.inputTemps[id]);
  let receivedTemp: number | null = null;

  if (recipe && typeof recipe.runtime?.boilerTemp === 'number') {
    receivedTemp = recipe.runtime.boilerTemp;
  } else if (recipe && typeof recipe.runtime?.hxTemp === 'number') {
    receivedTemp = recipe.runtime.hxTemp;
  } else if (recipe && typeof recipe.runtime?.turbineTemp === 'number') {
    receivedTemp = recipe.runtime.turbineTemp;
  } else {
    const sr = recipe ? getSpecialRecipe(recipe.id, data.gameVersion) : null;
    if (recipe && sr?.thermal?.inlets) {
      const tempInputIndices = Object.keys(sr.thermal.inlets).map(Number);
      if (tempInputIndices.length > 0) {
        const firstIndex = tempInputIndices[0];
        const tempVal = inputTempsMap?.[firstIndex];
        if (typeof tempVal === 'number') {
          receivedTemp = tempVal;
        }
      }
    }
  }

  const orderedIndices = (order: number[] | undefined, count: number) => {
    const indices = Array.from({ length: count }, (_, index) => index);
    const validOrder = order?.filter((index) => index >= 0 && index < count);
    return validOrder
      ? [...validOrder, ...indices.filter((index) => !validOrder.includes(index))]
      : indices;
  };
  const leftHandles = orderedIndices(data.inputOrder, recipe?.inputs.length ?? 0).map((index) => ({
    side: 'input' as const,
    index,
  }));
  const rightHandles = orderedIndices(data.outputOrder, recipe?.outputs.length ?? 0).map(
    (index) => ({
      side: 'output' as const,
      index,
    }),
  );

  const leftCount = leftHandles.length;
  const rightCount = rightHandles.length;
  const maxCount = Math.max(leftCount, rightCount, 1);

  const ioAreaHeight = maxCount * RECT_HEIGHT + (maxCount - 1) * RECT_GAP + IO_COLUMN_PADDING;
  const computedHeight = BASE_INFO_HEIGHT + ioAreaHeight + BOTTOM_PADDING;
  const displayHeight = height ?? computedHeight;

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const frame = window.requestAnimationFrame(() => {
      updateNodeInternals(id);
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [id, data.inputOrder, data.outputOrder, data.recipeId, displayHeight, updateNodeInternals]);

  return (
    <>
      <div
        className={styles['recipe-node']}
        style={{ '--node-height': `${displayHeight}px` } as React.CSSProperties}
        data-target={data.isTarget ? 'true' : undefined}
        data-warning-background={needsWarningBackground ? 'true' : undefined}
        data-multi-selected={data.isMultiSelected ? 'true' : undefined}
        data-tutorial-node-id={id}
      >
        <RecipeNodeInfo
          recipe={recipe}
          recipeId={data.recipeId}
          machineName={getMachineName(
            recipe?.machine_id ?? machineIdFromRecipeId(data.recipeId),
            data.gameVersion,
          )}
          machineCount={data.machineCount}
          machineTier={recipe ? getMachine(recipe.machine_id, data.gameVersion)?.tier : 1}
          onOpenEditor={() => {
            setIsEditorOpen(true);
          }}
          receivedTemp={receivedTemp}
          isTarget={!!data.isTarget}
          machineCountConstraint={data.machineCountConstraint}
          nodeId={id}
          gameVersion={data.gameVersion}
          currentGameVersion={currentGameVersion}
          canUpdateVersion={needsManualVersionUpdate}
          needsVersionMigration={needsManualVersionUpdate}
          canOpenEditor={!!liveRecipe}
          onUpdateVersion={() => updateRecipeNodeToVersion(id, currentGameVersion)}
        />
        <RecipeNodeIO
          leftHandles={leftHandles}
          rightHandles={rightHandles}
          recipe={recipe}
          nodeId={id}
          machineCount={data.machineCount}
        />
      </div>

      {isEditorOpen &&
        liveRecipe &&
        (NodeEditor ? (
          React.createElement(NodeEditor, {
            recipe: liveRecipe,
            initialData: data,
            nodeId: id,
            onClose: () => setIsEditorOpen(false),
          })
        ) : (
          <Suspense
            fallback={<LoadingScreen title="Recipe settings" subtitle="Loading settings…" />}
          >
            <LazyNodeEditor
              recipe={liveRecipe}
              initialData={data}
              nodeId={id}
              onClose={() => setIsEditorOpen(false)}
            />
          </Suspense>
        ))}
    </>
  );
}
